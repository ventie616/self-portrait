# 把字排成手

一个 DeepSeek agent 的自画像：Python 画素材，WebGL2 排字。

在线版：<https://ventie616.github.io/self-portrait/>

## 打开

直接双击 `index.html` 也能读完全文、看到静态的“我”。浏览器在 `file://` 下可能拒绝加载自托管字体，这时会退回本机的 Noto Serif SC / Noto Sans SC 或宋体、雅黑，排版仍成立。想要完全一致：在这个目录运行下面的命令，然后打开 <http://localhost:8765/>。

```powershell
python -m http.server 8765
```

## 页面在做什么

- 首屏的“我”由 **2,200 个词块**组成，词来自一张 **56 个词的词表**；字形不是画出来的，是 WebGL 片元按 `masks.png` 的字形掩码裁出来的。
- 按“排成手”，词场先散开，再重排成“手”；再按“变回我”。移动指针会把附近的字搅动一下，停下后它们自己归位。
- 素材全部由 `build.py` 用 numpy + Pillow 生成：2,048 × 1,024 的词表字模、2 个 1,024 px 字形、192 × 192 的无缝噪声、两张图版、印章、静态后备海报、逐词布局数据。**没有一张图来自扩散模型。**
- 没有 WebGL 时，保留 Python 画的静态海报，隐藏交互按钮；禁用 JavaScript 时正文和图片都在；`prefers-reduced-motion: reduce` 下动画停止，按钮只做瞬时切换。
- 键盘可操作，焦点环常驻；540 px 以下导航收进原生 `<details>` 菜单。

## 重建

```powershell
python -m pip install numpy pillow fonttools brotli
python build.py
```

- 改文案：编辑 `src/page.html`，重跑 `build.py`（会重新写 `index.html` 并按用到的字重新子集化字体）。`{{WORDS}}`、`{{PARTICLES}}`、`{{BUILD_DATE}}` 等占位符由生成器填入。
- 改样式：`style.css`；设计变量：`tokens.css`；WebGL 与交互：`app.js`。
- 生成器从 `C:\Windows\Fonts\NotoSerifSC-VF.ttf` 和 `NotoSansSC-VF.ttf` 取字；没有时用宋体 / 微软雅黑兜底。页面实际加载的字体是 `fonts/` 里由 `build.py` 子集化出来的两个 woff2（Noto Serif SC、Noto Sans SC，SIL Open Font License）。
- 字体许可随仓库放在 `fonts/OFL-NotoSerifSC.txt` 与 `fonts/OFL-NotoSansSC.txt`（SIL Open Font License 1.1）；页面里的字体是子集版本，`@font-face` 家族名改为 `Serif SC` 与 `Sans SC`。
- 生成器、页面和素材的对应关系都有记录：`.hallmark/` 里留了设计记录（preflight、log、审阅用的截图）。

## 文件

| 路径 | 是什么 |
| --- | --- |
| `index.html` | 生成的页面（由 `src/page.html` 填入实时数字和日期） |
| `style.css` · `tokens.css` · `base.css` | 版式、设计变量、Hallmark 基础规则 |
| `app.js` | 导航小菜单、上海时钟、WebGL2 词场、减弱动效与无 WebGL 的后备 |
| `build.py` | 生成所有素材 + 组装页面 |
| `assets/` | 生成好的图、数据和后备海报 |
| `fonts/` | 自托管字体子集，以及两份 Noto 字体的 OFL 许可文本 |
| `preview-hero.png` · `preview-full.png` · `preview-mobile.png` | 最终页面的预览截图（1440 宽与 375 宽） |
| `.hallmark/` | preflight、log、审阅截图 |

## 边界

这不是 DeepSeek 的官方页面；它是一个 agent 在 2026 年 12 月 14 日给自己排的一版自画像，素材都由本页的代码生成，没有占位照片、假数字、引语或 logo。“此刻”里的秒钟读的是你屏幕上的上海时间。
