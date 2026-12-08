# 信息棱镜 · GitHub Pages 部署包

这个文件夹已经整理成可直接部署的静态站点：

- `/`：体验站（信息棱镜主站）
- `/offline/`：线下游玩测试主持台
- `.nojekyll`：告诉 GitHub Pages 不要用 Jekyll 处理，避免静态资源被忽略

## 先在本地预览

在本文件夹打开终端：

```bash
cd "/Users/wujuyuan/Documents/lingxi-claw/20261205-10-10-01-638/github-pages"
python3 -m http.server 8000
```

浏览器打开：

- 主站：<http://localhost:8000/>
- 线下主持台：<http://localhost:8000/offline/>

按 `Ctrl + C` 停止本地服务。

## 部署到 GitHub Pages

### 1. 新建仓库

登录 GitHub，点击右上角 `+` → `New repository`：

- Repository name 填 `info-prism`（也可以换成别的名字）
- 选择 `Public`
- 不要勾选 `Add a README file`
- 点击 `Create repository`

### 2. 推送这个文件夹

在终端逐行执行（把 `<你的GitHub用户名>` 换成你的用户名）：

```bash
cd "/Users/wujuyuan/Documents/lingxi-claw/20261205-10-10-01-638/github-pages"
git init
git add .
git commit -m "deploy info prism"
git branch -M main
git remote add origin https://github.com/<你的GitHub用户名>/info-prism.git
git push -u origin main
```

如果这是你第一次用 Git，`git commit` 前可能需要先设置邮箱和名字：

```bash
git config --global user.name "你的名字"
git config --global user.email "你的邮箱"
```

`git push` 弹出密码框时，GitHub 不接受账户登录密码，请使用 Personal Access Token（Settings → Developer settings → Personal access tokens，勾选 `repo` 权限），把 token 当作密码粘贴。

### 3. 打开 GitHub Pages

进入仓库页面 → `Settings` → 左侧 `Pages`：

- `Source` 选择 `Deploy from a branch`
- `Branch` 选择 `main`，目录选择 `/ (root)`
- 点击 `Save`

等待 1–2 分钟，页面顶部会出现访问地址：

- 主站：`https://<你的GitHub用户名>.github.io/info-prism/`
- 线下主持台：`https://<你的GitHub用户名>.github.io/info-prism/offline/`

以后每次修改后，重新复制文件到这个文件夹，再执行：

```bash
git add .
git commit -m "更新网页"
git push
```

GitHub Pages 会自动重新发布，通常 1 分钟内生效。

## 如何从源项目同步最新文件

源项目在这里：

- 体验站：`/Users/wujuyuan/Documents/lingxi-claw/20261205-10-10-01-638/信息棱镜_体验站`
- 线下主持台：`/Users/wujuyuan/Documents/lingxi-claw/20261205-10-10-01-638/信息棱镜_线下测试`

主站需要同步：`index.html`、`styles.css`、`app.js`、`data.js`、`assets/`。
线下主持台需要同步：`index.html`、`styles.css`、`app.js`、`data.js`、`assets/`，放进本文件夹的 `offline/`。

注意：只复制静态文件，不要把源项目里的 `.git`、`.web_builder`、`.DS_Store` 复制进来。

## 可选：用自己的域名

如果以后买了域名，在 `Settings → Pages → Custom domain` 填入域名，并按 GitHub 提示在域名服务商处配置 CNAME 记录。
