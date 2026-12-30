# Keylo Console 开源许可与分发要求

项目整体及维护者自主改动采用 GNU Affero General Public License version 3 only（AGPL-3.0-only）。[原版许可正文](../LICENSE)取自 [Free Software Foundation](https://www.gnu.org/licenses/agpl-3.0.txt)。不自动授予 AGPL 后续版本的选择权。

Verluma 上游代码自其原始版本取得 MIT 许可；上游代码本身可按原许可取得。保留 zhe-qi 和 shadcn 原始 MIT 许可正文及版权、第三方素材和依赖的原有通知：[第三方材料与许可](third-party-notices.md)。历史已有发布权利不追溯撤回。外部依赖与独立服务保有各自许可，不能将其一律改标为 AGPL。

运行网络交互版本时，按 AGPL 第 13 节向远程使用者显著提供该运行版本对应源码的免费获取方式。预览及正式发布前必须验证：准确 commit/版本、源码归档或可访问仓库、构建及安装脚本、依赖和许可声明对应实际制品；源码不能包含运行凭据或个人业务数据。对容器、静态制品、离线包和第三方依赖分发核查相应许可及对应源码义务，不以仅链接默认分支替代准确运行版本。

登录页和管理台的源码与许可链接指向当前 Console 版本标签。部署者须核对链接可以访问，并与 `image-metadata.json` 中的运行版本和提交一致。镜像在 `/usr/share/doc/keylo-console/` 保留 `LICENSE`、`third-party-notices.md` 和 `DEPENDENCY-LICENSES.md`。标签 CI 使用 `KEYLO_BUILD_LICENSES=1` 在同一次生产构建中生成页面和依赖许可清单。整理镜像输入时将许可清单移出站点目录。源码通过对应版本标签提供。

未发布版本的公开预览可将源码和许可链接固定到已推送的完整提交。先确认工作区干净，
且提交可通过公开仓库访问，再在仓库根目录构建。

```bash
test -z "$(git status --porcelain)"
KEYLO_BUILD_LICENSES=1 VITE_KEYLO_CONSOLE_PREVIEW_SOURCE_SHA="$(git rev-parse HEAD)" pnpm build
```

该变量接受 40 位小写提交 SHA。正式标签构建保持变量未设置，继续链接对应版本标签。
公开预览须同时提供该提交的构建和安装材料，并保留第三方许可声明。

品牌使用规则和商标事项独立于代码开源许可，尚未完成商标注册或法律意见。
