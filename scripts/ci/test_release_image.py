"""验证镜像发布输入、文件布局和摘要。"""

import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import release_image as release


class ReleaseImageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], check=True,
                              capture_output=True, text=True).stdout.strip()

    def test_tag_requires_annotated_main_commit_and_matching_version(self):
        self.git("init", "-q")
        self.git("config", "user.name", "Release Test")
        self.git("config", "user.email", "release@example.test")
        (self.root / "package.json").write_text('{"version":"1.0.0"}', encoding="utf-8")
        (self.root / "apps/admin").mkdir(parents=True)
        (self.root / "apps/admin/package.json").write_text('{"version":"1.0.0"}', encoding="utf-8")
        self.git("add", "package.json", "apps/admin/package.json")
        self.git("commit", "-qm", "initial")
        sha = self.git("rev-parse", "HEAD")
        self.git("update-ref", "refs/remotes/origin/main", sha)
        self.git("tag", "-a", "v1.0.0", "-m", "release")
        self.git("tag", "v1.0.1")
        self.assertEqual(release.verify_tag(self.root, "tag", "v1.0.0"), sha)
        for ref_type, tag in [("branch", "v1.0.0"), ("tag", "1.0.0"), ("tag", "v1.0.1")]:
            with self.subTest(ref_type=ref_type, tag=tag), self.assertRaises(ValueError):
                release.verify_tag(self.root, ref_type, tag)
        self.git("update-ref", "-d", "refs/remotes/origin/main")
        with self.assertRaises(ValueError):
            release.verify_tag(self.root, "tag", "v1.0.0")

    def test_ci_run_and_artifact_must_match_exact_tag_and_sha(self):
        sha = "a" * 40
        run = {"id": 12, "path": ".github/workflows/ci.yml", "event": "push",
               "head_branch": "v1.0.0", "head_sha": sha, "status": "completed",
               "conclusion": "success", "repository": {"full_name": "bruceblink/Keylo-console"},
               "head_repository": {"full_name": "bruceblink/Keylo-console"}}
        artifact = {"name": f"console-dist-v1.0.0-{sha}", "expired": False, "size_in_bytes": 100,
                    "workflow_run": {"id": 12, "head_sha": sha}}
        artifacts = {"total_count": 1, "artifacts": [artifact]}
        self.assertEqual(release.verify_ci(run, artifacts, 12, "bruceblink/Keylo-console", "v1.0.0", sha),
                         artifact["name"])
        without_run = {key: value for key, value in artifact.items() if key != "workflow_run"}
        self.assertEqual(release.verify_ci(run, {"total_count": 1, "artifacts": [without_run]},
                                           12, "bruceblink/Keylo-console", "v1.0.0", sha), artifact["name"])
        for field, value in [("event", "workflow_dispatch"), ("head_branch", "main"),
                             ("head_sha", "b" * 40), ("conclusion", "failure"),
                             ("path", ".github/workflows/other.yml")]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                release.verify_ci({**run, field: value}, artifacts, 12, "bruceblink/Keylo-console", "v1.0.0", sha)
        with self.assertRaises(ValueError):
            release.verify_ci(run, artifacts, 12, "someone/Keylo-console", "v1.0.0", sha)
        for items in [[], [{**artifact, "expired": True}], [artifact, artifact],
                      [{**artifact, "workflow_run": {"id": 12, "head_sha": "b" * 40}}]]:
            with self.subTest(items=items), self.assertRaises(ValueError):
                release.verify_ci(run, {"total_count": len(items), "artifacts": items},
                                  12, "bruceblink/Keylo-console", "v1.0.0", sha)

    def test_package_contains_only_dist_and_dependency_license(self):
        dist = self.root / "dist"
        (dist / ".vite").mkdir(parents=True)
        (dist / "index.html").write_text("page", encoding="utf-8")
        (dist / ".vite/license.md").write_text("licenses", encoding="utf-8")
        package = self.root / "package"
        release.pack(dist, package)
        release.verify_package(package)
        self.assertEqual((package / "DEPENDENCY-LICENSES.md").read_text(), "licenses")
        self.assertFalse((package / "dist/.vite/license.md").exists())
        (package / "extra").write_text("unexpected", encoding="utf-8")
        with self.assertRaises(ValueError):
            release.verify_package(package)
        (package / "extra").unlink()
        (package / "dist/link").symlink_to(self.root)
        with self.assertRaises(ValueError):
            release.verify_package(package)

    def test_metadata_and_checksums_bind_platforms_and_files(self):
        sha = "a" * 40
        digest = "sha256:" + "b" * 64
        manifest = {"manifests": [
            {"platform": {"os": "linux", "architecture": "amd64"}, "digest": "sha256:" + "c" * 64},
            {"platform": {"os": "linux", "architecture": "arm64", "variant": "v8"},
             "digest": "sha256:" + "d" * 64}]}
        pair = {"source_ref": "main", "release": None, "commit": "e" * 40, "sha256": "f" * 64,
                "openapi_version": "1.21.0", "operation_count": 142}
        metadata = release.image_metadata("v1.0.1", sha, 12, digest, manifest, pair)
        self.assertEqual(metadata["source_commit"], sha)
        self.assertEqual(metadata["schema_version"], 2)
        self.assertIsNone(metadata["keylo"]["release"])
        self.assertEqual(metadata["keylo"]["source_ref"], "main")
        self.assertEqual(metadata["keylo"]["openapi_version"], "1.21.0")
        self.assertEqual(metadata["keylo"]["operation_count"], 142)
        self.assertEqual(metadata["keylo"]["openapi_source_commit"], "e" * 40)
        self.assertNotIn("source_commit", metadata["keylo"])
        self.assertEqual(metadata["platform_digests"]["linux/arm64"], "sha256:" + "d" * 64)
        self.assertEqual(metadata["keylo"]["openapi_sha256"], "f" * 64)
        published = {**pair, "source_ref": "v3.0.2", "release": "v3.0.2"}
        released = release.image_metadata("v1.0.1", sha, 12, digest, manifest, published)
        self.assertEqual(released["keylo"]["release"], "v3.0.2")
        self.assertEqual(released["keylo"]["source_ref"], "v3.0.2")
        with self.assertRaises(ValueError):
            release.image_metadata("v1.0.1", sha, 12, digest, manifest, {**pair, "release": "v3.0.2"})
        with self.assertRaises(ValueError):
            release.image_metadata("v1.0.1", sha, 12, digest, {"manifests": manifest["manifests"][:1]}, pair)
        with self.assertRaises(ValueError):
            release.image_metadata("v1.0.1", sha, 12, digest,
                                   {"manifests": manifest["manifests"] + [manifest["manifests"][0]]}, pair)
        names = ["keylo-console-1.0.0-linux-amd64.docker.tar.gz",
                 "keylo-console-1.0.0-linux-arm64.docker.tar.gz", "image-metadata.json"]
        for name in names:
            (self.root / name).write_bytes(name.encode())
        release.write_checksums(self.root, "1.0.0")
        expected = "".join(f"{hashlib.sha256(name.encode()).hexdigest()}  {name}\n" for name in names)
        self.assertEqual((self.root / "SHA256SUMS").read_text(), expected)

    def test_pair_source_requires_explicit_valid_provenance(self):
        pair = {"source_ref": "main", "release": None, "commit": "a" * 40, "sha256": "b" * 64,
                "openapi_version": "1.21.0", "operation_count": 142}
        path = self.root / ".github/keylo-openapi-pair.json"
        path.parent.mkdir()
        path.write_text(json.dumps(pair), encoding="utf-8")
        self.assertEqual(release.paired_source(self.root), pair)
        published = {**pair, "source_ref": "v3.0.2", "release": "v3.0.2"}
        path.write_text(json.dumps(published), encoding="utf-8")
        self.assertEqual(release.paired_source(self.root), published)
        for changes in ({"source_ref": "unknown"}, {"release": "v3.0.2"},
                        {"source_ref": "v3.0.2", "release": None},
                        {"source_ref": "v03.0.2", "release": "v03.0.2"},
                        {"source_ref": "v3.0.2", "release": "v3.0.3"},
                        {"commit": "a" * 39}, {"sha256": "b" * 63},
                        {"openapi_version": "latest"}, {"operation_count": True}, {"operation_count": 0}):
            path.write_text(json.dumps({**pair, **changes}), encoding="utf-8")
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                release.paired_source(self.root)

    def test_openapi_checks_digest_version_and_actual_implemented_operations(self):
        spec = {"info": {"version": "1.21.0"}, "paths": {
            "/a": {"parameters": [], "get": {"operationId": "getA"}},
            "/b": {"post": {"operationId": "postB"}}},
            "x-implemented-operations": ["getA", "postB"]}
        path = self.root / "openapi.json"
        pair = {"openapi_version": "1.21.0", "operation_count": 2}

        def write_spec(value):
            data = json.dumps(value).encode()
            path.write_bytes(data)
            return {**pair, "sha256": hashlib.sha256(data).hexdigest()}

        valid = write_spec(spec)
        release.verify_openapi(path, valid)
        for changes in ({"sha256": "0" * 64}, {"openapi_version": "1.20.0"}, {"operation_count": 3}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                release.verify_openapi(path, {**valid, **changes})
        for invalid in (
            {**spec, "x-implemented-operations": ["getA", "getA"]},
            {**spec, "x-implemented-operations": ["getA", "missing"]},
            {**spec, "paths": {"/a": {"get": {"operationId": "getA"}},
                               "/b": {"post": {"operationId": "getA"}}}},
            {**spec, "paths": {"/a": {"get": {}}, "/b": {"post": {"operationId": "postB"}}}},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                release.verify_openapi(path, write_spec(invalid))

    def test_workflow_reuses_ci_and_uploads_before_promoting(self):
        repo = Path(__file__).resolve().parents[2]
        workflow = (repo / ".github/workflows/release.yml").read_text(encoding="utf-8")
        ci = (repo / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        setup = (repo / ".github/actions/frontend-setup/action.yml").read_text(encoding="utf-8")
        self.assertIn("release_image.py pair-commit", setup)
        self.assertIn('release_image.py verify-openapi --spec "$file"', setup)
        self.assertIn("/Keylo/$commit/docs/design/keylo.openapi.json", setup)
        self.assertIn("workflow_dispatch:", workflow)
        self.assertNotIn("  push:", workflow)
        self.assertNotIn("pnpm ", workflow)
        self.assertNotIn("npm ", workflow)
        self.assertIn('gh run download "$CI_RUN_ID" --name "$artifact"', workflow)
        self.assertIn("target: release", workflow)
        self.assertIn("platforms: linux/amd64,linux/arm64", workflow)
        self.assertIn("push-by-digest=true", workflow)
        self.assertIn("cosign verify --certificate-identity", workflow)
        self.assertIn("org.opencontainers.image.revision", workflow)
        self.assertLess(workflow.index("保存离线镜像并核对文件"), workflow.index("保存镜像交付产物"))
        self.assertLess(workflow.index("保存镜像交付产物"), workflow.index("提升版本标签并核对摘要"))
        self.assertIn("console-dist-${{ github.ref_name }}-${{ steps.package.outputs.sha }}", ci)
        self.assertIn("KEYLO_BUILD_LICENSES:", ci)
        self.assertIn("steps.checks.outputs.devConfig == 'true'", ci)


if __name__ == "__main__":
    unittest.main()
