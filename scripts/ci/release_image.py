#!/usr/bin/env python3
"""核对 Console 镜像发布输入并准备离线交付文件。"""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

TAG = re.compile(r"v(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)")
SHA = re.compile(r"[0-9a-f]{40}")
HASH = re.compile(r"[0-9a-f]{64}")
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
IMAGE = "ghcr.io/bruceblink/keylo-console"
REPOSITORY = "bruceblink/keylo-console"
PLATFORMS = ("linux/amd64", "linux/arm64")
HTTP_METHODS = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def git(root, *args):
    result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    require(result.returncode == 0, "Git 引用不存在或无法核验")
    return result.stdout.strip()


def verify_tag(root, ref_type, tag):
    require(ref_type == "tag" and TAG.fullmatch(tag), "发布必须在正式版本标签上运行")
    ref = "refs/tags/" + tag
    require(git(root, "cat-file", "-t", ref) == "tag", "发布需要附注标签")
    sha = git(root, "rev-parse", "--verify", ref + "^{commit}")
    require(SHA.fullmatch(sha) and git(root, "rev-parse", "HEAD") == sha, "检出提交与标签不一致")
    git(root, "merge-base", "--is-ancestor", sha, "refs/remotes/origin/main")
    for package in ("package.json", "apps/admin/package.json"):
        version = json.loads((root / package).read_text(encoding="utf-8"))["version"]
        require(version == tag[1:], "包版本与标签不一致")
    return sha


def artifact_name(tag, sha):
    require(TAG.fullmatch(tag) and SHA.fullmatch(sha), "标签或提交格式无效")
    return f"console-dist-{tag}-{sha}"


def verify_ci(run, artifacts, run_id, repository, tag, sha):
    name = artifact_name(tag, sha)
    require(repository.lower() == REPOSITORY, "发布仓库不匹配")
    require(run.get("id") == run_id and run.get("path") == ".github/workflows/ci.yml"
            and run.get("event") == "push" and run.get("head_branch") == tag
            and run.get("head_sha") == sha and run.get("status") == "completed"
            and run.get("conclusion") == "success", "CI 运行与标签提交不匹配或未成功")
    for field in ("repository", "head_repository"):
        require(run.get(field, {}).get("full_name", "").lower() == repository.lower(), "CI 仓库不匹配")
    items = artifacts.get("artifacts", [])
    require(artifacts.get("total_count") == len(items), "CI 产物列表不完整")
    matches = [item for item in items if item.get("name") == name]
    require(len(matches) == 1, "匹配的 CI 产物必须恰好有一个")
    item = matches[0]
    require(item.get("expired") is False and item.get("size_in_bytes", 0) > 0, "CI 产物已过期或为空")
    if item.get("workflow_run") is not None:
        require(item["workflow_run"].get("id") == run_id
                and item["workflow_run"].get("head_sha") == sha, "CI 产物来源不匹配")
    return name


def regular_tree(directory):
    require(directory.is_dir() and not directory.is_symlink(), "产物目录无效")
    for path in directory.rglob("*"):
        require(not path.is_symlink() and (path.is_file() or path.is_dir()), "产物包含链接或特殊文件")


def verify_package(directory):
    regular_tree(directory)
    require({path.name for path in directory.iterdir()} == {"dist", "DEPENDENCY-LICENSES.md"},
            "发布输入只能包含 dist 和依赖许可")
    require((directory / "dist/index.html").is_file()
            and (directory / "dist/index.html").stat().st_size > 0, "缺少前端入口")
    license_file = directory / "DEPENDENCY-LICENSES.md"
    require(license_file.is_file() and license_file.stat().st_size > 0, "缺少依赖许可")
    require(not (directory / "dist/.vite/license.md").exists(), "依赖许可仍在前端目录")


def pack(dist, output):
    regular_tree(dist)
    license_file = dist / ".vite/license.md"
    require(license_file.is_file() and license_file.stat().st_size > 0, "构建未生成依赖许可")
    require((dist / "index.html").is_file(), "构建缺少前端入口")
    output.mkdir()
    shutil.move(str(license_file), output / "DEPENDENCY-LICENSES.md")
    shutil.copytree(dist, output / "dist")
    verify_package(output)


def validate_pair(pair):
    require(isinstance(pair, dict) and set(pair) == {
        "source_ref", "release", "commit", "sha256", "openapi_version", "operation_count"
    }, "配对 OpenAPI 字段无效")
    ref, release = pair["source_ref"], pair["release"]
    require((ref == "main" and release is None) or
            (isinstance(ref, str) and TAG.fullmatch(ref) and release == ref), "配对来源无效")
    require(isinstance(pair["commit"], str) and SHA.fullmatch(pair["commit"])
            and isinstance(pair["sha256"], str) and HASH.fullmatch(pair["sha256"]), "配对摘要无效")
    version = pair["openapi_version"]
    require(isinstance(version, str) and TAG.fullmatch("v" + version), "OpenAPI 版本无效")
    count = pair["operation_count"]
    require(type(count) is int and count > 0, "OpenAPI 操作数无效")
    return pair


def paired_source(root):
    return validate_pair(read_json(root / ".github/keylo-openapi-pair.json"))


def verify_openapi(path, pair):
    data = path.read_bytes()
    require(hashlib.sha256(data).hexdigest() == pair["sha256"], "OpenAPI SHA-256 不匹配")
    spec = json.loads(data)
    require(spec.get("info", {}).get("version") == pair["openapi_version"], "OpenAPI 版本不匹配")
    implemented = spec.get("x-implemented-operations")
    require(isinstance(implemented, list) and all(isinstance(item, str) and item for item in implemented),
            "OpenAPI 已实现操作列表无效")
    ids = []
    for methods in spec["paths"].values():
        for method, operation in methods.items():
            if method in HTTP_METHODS:
                require(isinstance(operation, dict) and isinstance(operation.get("operationId"), str)
                        and operation["operationId"], "OpenAPI 操作缺少标识")
                ids.append(operation["operationId"])
    require(len(ids) == len(set(ids)) == len(implemented) == len(set(implemented)) == pair["operation_count"]
            and set(ids) == set(implemented), "OpenAPI 操作标识或数量不匹配")


def image_metadata(tag, sha, run_id, digest, manifest, pair):
    artifact_name(tag, sha)
    require(isinstance(run_id, int) and run_id > 0 and DIGEST.fullmatch(digest), "镜像摘要或运行 ID 无效")
    validate_pair(pair)
    platforms = {}
    for item in manifest.get("manifests", []):
        platform = item.get("platform", {})
        if platform.get("os") == "unknown" and platform.get("architecture") == "unknown":
            require(item.get("annotations", {}).get("vnd.docker.reference.type") == "attestation-manifest",
                    "未知镜像描述符")
            continue
        name = f"{platform.get('os')}/{platform.get('architecture')}"
        require(name in PLATFORMS and name not in platforms and DIGEST.fullmatch(item.get("digest", "")),
                "镜像平台或摘要无效")
        platforms[name] = item["digest"]
    require(set(platforms) == set(PLATFORMS), "镜像必须包含两个 Linux 平台")
    return {"schema_version": 2, "tag": tag, "version": tag[1:], "source_commit": sha,
            "ci_run_id": run_id, "image": IMAGE, "digest": digest, "platform_digests": platforms,
            "keylo": {"release": pair["release"], "source_ref": pair["source_ref"],
                      "openapi_source_commit": pair["commit"], "openapi_sha256": pair["sha256"],
                      "openapi_version": pair["openapi_version"], "operation_count": pair["operation_count"]}}


def write_checksums(directory, version):
    require(TAG.fullmatch("v" + version), "版本格式无效")
    names = [f"keylo-console-{version}-linux-{arch}.docker.tar.gz" for arch in ("amd64", "arm64")]
    names.append("image-metadata.json")
    lines = []
    for name in names:
        path = directory / name
        require(path.is_file() and not path.is_symlink() and path.stat().st_size > 0, "发布文件缺失")
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
        lines.append(f"{digest.hexdigest()}  {name}\n")
    (directory / "SHA256SUMS").write_text("".join(lines), encoding="utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("pair-commit")
    verify = commands.add_parser("verify-openapi")
    verify.add_argument("--spec", type=Path, required=True)
    tag = commands.add_parser("tag")
    tag.add_argument("--ref-type", required=True)
    tag.add_argument("--tag", required=True)
    ci = commands.add_parser("ci")
    for name in ("run", "artifacts"):
        ci.add_argument("--" + name, type=Path, required=True)
    ci.add_argument("--run-id", type=int, required=True)
    ci.add_argument("--repo", required=True)
    ci.add_argument("--tag", required=True)
    ci.add_argument("--sha", required=True)
    for name in ("pack", "package"):
        command = commands.add_parser(name)
        command.add_argument("--directory", type=Path, required=True)
        if name == "pack":
            command.add_argument("--output", type=Path, required=True)
    metadata = commands.add_parser("metadata")
    metadata.add_argument("--tag", required=True)
    metadata.add_argument("--sha", required=True)
    metadata.add_argument("--run-id", type=int, required=True)
    metadata.add_argument("--digest", required=True)
    metadata.add_argument("--manifest", type=Path, required=True)
    metadata.add_argument("--output", type=Path, required=True)
    sums = commands.add_parser("checksums")
    sums.add_argument("--directory", type=Path, required=True)
    sums.add_argument("--version", required=True)
    args = parser.parse_args()
    try:
        if args.command == "pair-commit":
            print(paired_source(Path.cwd())["commit"])
        elif args.command == "verify-openapi":
            verify_openapi(args.spec, paired_source(Path.cwd()))
            print("Keylo OpenAPI 配对校验通过")
        elif args.command == "tag":
            print(verify_tag(Path.cwd(), args.ref_type, args.tag))
        elif args.command == "ci":
            print(verify_ci(read_json(args.run), read_json(args.artifacts), args.run_id,
                            args.repo, args.tag, args.sha))
        elif args.command == "pack":
            pack(args.directory, args.output)
        elif args.command == "package":
            verify_package(args.directory)
        elif args.command == "metadata":
            data = image_metadata(args.tag, args.sha, args.run_id, args.digest,
                                  read_json(args.manifest), paired_source(Path.cwd()))
            args.output.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        elif args.command == "checksums":
            write_checksums(args.directory, args.version)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"镜像发布检查失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
