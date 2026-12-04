# 界面层专用依赖放 devDependencies，dependencies 只留主进程运行时

`electron-vite` 构建界面层时不论依赖写在 `package.json` 哪一栏都会全部打包进前端产物，而 `electron-builder` 会把 `dependencies` 及其完整闭包原样塞进 `app.asar`。把界面层专用的库误放在 `dependencies` 会让安装包平白暴涨一倍以上并拖慢签名与更新（曾让 `app.asar` 膨胀到 241 MB）；因此约定 `dependencies` 严格只放主进程与预加载在运行时外部加载的包，界面层专用包一律放 `devDependencies`。新增主进程原生模块或自带二进制的包切忌误放 `devDependencies`，否则打包后会因找不到外部文件而在运行时崩溃。
