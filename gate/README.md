# yoyo-gate 单文件打包 + 自动上传

## 目录约定

| 路径 | 说明 |
|------|------|
| `build/yoyo-gate-inner.exe` | 采集程序（可提交） |
| `build/.env` | **可提交模板**（不含服务器密钥） |
| `launcher/` | Windows 启动器源码 |
| `pack.py` | 交叉编译并打包 |
| `yoyo-gate.exe` / `../yoyo-gate.exe` | **产物，勿提交** |

## 远端上传

```
POST /yoyo/gate/collect
Authorization: Bearer {chatGateUploadToken}
```

发工具前会把 `chatGateUploadToken` 与解析到的上传地址通过 `pack.py --server/--token` **只注入产物**，不改 `build/.env`。

## 打包

```bash
# 模板打包（SERVER/TOKEN 仍为空）
cd gate && python3 pack.py

# 注入上传配置（机器人自动这样调）
python3 pack.py --server 'http://host:2536/yoyo/gate/collect' --token '…'
```

或 `~下载抽卡工具` / `~抽卡帮助`。
