# Everfall 许可证与第三方资源声明

本文件记录 Everfall 的项目许可证，以及随程序分发或编译进程序的第三方代码与资源的原始许可证。

## 许可证适用范围

- Everfall 原创程序代码，以及未单独标注许可证且由本项目原创的资源，采用 **MIT License**。
- 第三方代码和第三方资源不因被收录、修改或打包进 Everfall 而改变许可证；它们继续适用下文列出的原始许可证。
- 本文件中的中文内容仅用于说明许可证与资源的对应关系。发生解释差异时，以各许可证的英文原文及上游发布者的原始声明为准。
- 本文件不是法律意见。

## 1. Everfall — MIT License

Copyright (c) 2026 Everfall contributors

### MIT License 原文

```text
MIT License

Copyright (c) 2026 Everfall contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 2. 第三方程序代码

### Three.js 0.180.0 — MIT License

- 项目：Three.js
- 上游地址：<https://github.com/mrdoob/three.js>
- 在本项目中的用途：浏览器端 3D 渲染；发行版中相关代码已编译进浏览器脚本。
- 原始许可证文件：`node_modules/three/LICENSE`

```text
The MIT License

Copyright © 2010-2025 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### ws 8.21.1 — MIT License

- 项目：ws
- 上游地址：<https://github.com/websockets/ws>
- 在本项目中的用途：Node.js WebSocket 服务；可运行发行包中保留了 `node_modules/ws/`。
- 原始许可证文件：`node_modules/ws/LICENSE`

```text
Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com>
Copyright (c) 2013 Arnout Kazemier and contributors
Copyright (c) 2016 Luigi Pinca and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## 3. 第三方美术、动画与音频资源

本节列出的资源均由上游作者以 **Creative Commons CC0 1.0 Universal** 发布。署名不是 CC0 的强制要求，但本项目保留作者、来源和资源名称，以便追溯。

### KayKit — Kay Lousberg

许可证：CC0 1.0 Universal

| 原始资源包 | 本项目使用内容 | 官方来源 |
| --- | --- | --- |
| KayKit Character Pack: Adventurers, Free 2.0 | `Knight.glb`、`Ranger.glb`、`Mage.glb` | <https://kaylousberg.itch.io/kaykit-adventurers> |
| KayKit Character Animations, Free 1.1 | `Rig_Medium_General.glb`、`Rig_Medium_MovementBasic.glb`、`Rig_Medium_CombatMelee.glb`、`Rig_Medium_CombatRanged.glb` | <https://kaylousberg.itch.io/kaykit-character-animations> |

运行资源目录：`public/playable/assets/third-party/kaykit/`

随附的上游声明与来源记录：

- `public/playable/assets/third-party/kaykit/LICENSE-CC0.txt`
- `public/playable/assets/third-party/kaykit/PROVENANCE.md`

### Quaternius

许可证：CC0 1.0 Universal

| 原始资源包 | 本项目使用内容 | 官方来源 |
| --- | --- | --- |
| Ultimate Monsters | Green Blob、Dog、Ghost、Goleling 模型及关联贴图 | <https://quaternius.com/packs/ultimatemonsters.html> |
| Ultimate Stylized Nature Pack | Maple Tree、Dead Tree 模型及关联贴图 | <https://quaternius.com/packs/ultimatestylizednature.html> |
| RPG Essentials Pack | Animated Chest、Barrel、Gems 模型及关联贴图 | <https://quaternius.com/packs/rpg.html> |

运行资源目录：`public/playable/assets/third-party/quaternius/`

随附的上游声明与来源记录：

- `public/playable/assets/third-party/quaternius/LICENSE-CC0.txt`
- `public/playable/assets/third-party/quaternius/PROVENANCE.md`

### Kenney 音效

作者：Kenney

许可证：CC0 1.0 Universal

| 原始资源包 | 本项目使用文件 | 官方来源 |
| --- | --- | --- |
| RPG Audio | `melee.ogg`、`melee-2.ogg`、`impact.ogg`、`coins.ogg`、`equip.ogg` | <https://kenney.nl/assets/rpg-audio> |
| Interface Sounds | `ui-click.ogg`、`ui-confirm.ogg`、`ui-error.ogg` | <https://kenney.nl/assets/interface-sounds> |

运行资源目录：`public/playable/assets/audio/sfx/`

### OpenGameArt 音乐

许可证：CC0 1.0 Universal

| 本项目文件 | 原始作品与作者 | 官方来源 |
| --- | --- | --- |
| `music/battle-hope.ogg` | “Hope (Orchestral battle music)” — MintoDog | <https://opengameart.org/content/hopeorchestral-battle-music> |
| `music/exploration-cathedral.ogg` | “Cathedral in the forest (ambient loop)” — congusbongus | <https://opengameart.org/content/cathedral-in-the-forest-ambient-loop> |

运行资源目录：`public/playable/assets/audio/music/`

音频下载时间、文件哈希与详细来源记录见 `public/playable/assets/audio/AUDIO_CREDITS.md`。

## 4. Creative Commons CC0 1.0 Universal 原文

以下是上述第三方美术、动画与音频资源所采用的 CC0 1.0 Universal 法律文本。官方永久链接：<https://creativecommons.org/publicdomain/zero/1.0/legalcode.en>

```text
Creative Commons Legal Code

CC0 1.0 Universal

    CREATIVE COMMONS CORPORATION IS NOT A LAW FIRM AND DOES NOT PROVIDE
    LEGAL SERVICES. DISTRIBUTION OF THIS DOCUMENT DOES NOT CREATE AN
    ATTORNEY-CLIENT RELATIONSHIP. CREATIVE COMMONS PROVIDES THIS
    INFORMATION ON AN "AS-IS" BASIS. CREATIVE COMMONS MAKES NO WARRANTIES
    REGARDING THE USE OF THIS DOCUMENT OR THE INFORMATION OR WORKS
    PROVIDED HEREUNDER, AND DISCLAIMS LIABILITY FOR DAMAGES RESULTING FROM
    THE USE OF THIS DOCUMENT OR THE INFORMATION OR WORKS PROVIDED
    HEREUNDER.

Statement of Purpose

The laws of most jurisdictions throughout the world automatically confer
exclusive Copyright and Related Rights (defined below) upon the creator
and subsequent owner(s) (each and all, an "owner") of an original work of
authorship and/or a database (each, a "Work").

Certain owners wish to permanently relinquish those rights to a Work for
the purpose of contributing to a commons of creative, cultural and
scientific works ("Commons") that the public can reliably and without fear
of later claims of infringement build upon, modify, incorporate in other
works, reuse and redistribute as freely as possible in any form whatsoever
and for any purposes, including without limitation commercial purposes.
These owners may contribute to the Commons to promote the ideal of a free
culture and the further production of creative, cultural and scientific
works, or to gain reputation or greater distribution for their Work in
part through the use and efforts of others.

For these and/or other purposes and motivations, and without any
expectation of additional consideration or compensation, the person
associating CC0 with a Work (the "Affirmer"), to the extent that he or she
is an owner of Copyright and Related Rights in the Work, voluntarily
elects to apply CC0 to the Work and publicly distribute the Work under its
terms, with knowledge of his or her Copyright and Related Rights in the
Work and the meaning and intended legal effect of CC0 on those rights.

1. Copyright and Related Rights. A Work made available under CC0 may be
protected by copyright and related or neighboring rights ("Copyright and
Related Rights"). Copyright and Related Rights include, but are not
limited to, the following:

  i. the right to reproduce, adapt, distribute, perform, display,
     communicate, and translate a Work;
 ii. moral rights retained by the original author(s) and/or performer(s);
iii. publicity and privacy rights pertaining to a person's image or
     likeness depicted in a Work;
 iv. rights protecting against unfair competition in regards to a Work,
     subject to the limitations in paragraph 4(a), below;
  v. rights protecting the extraction, dissemination, use and reuse of data
     in a Work;
 vi. database rights (such as those arising under Directive 96/9/EC of the
     European Parliament and of the Council of 11 March 1996 on the legal
     protection of databases, and under any national implementation
     thereof, including any amended or successor version of such
     directive); and
vii. other similar, equivalent or corresponding rights throughout the
     world based on applicable law or treaty, and any national
     implementations thereof.

2. Waiver. To the greatest extent permitted by, but not in contravention
of, applicable law, Affirmer hereby overtly, fully, permanently,
irrevocably and unconditionally waives, abandons, and surrenders all of
Affirmer's Copyright and Related Rights and associated claims and causes
of action, whether now known or unknown (including existing as well as
future claims and causes of action), in the Work (i) in all territories
worldwide, (ii) for the maximum duration provided by applicable law or
treaty (including future time extensions), (iii) in any current or future
medium and for any number of copies, and (iv) for any purpose whatsoever,
including without limitation commercial, advertising or promotional
purposes (the "Waiver"). Affirmer makes the Waiver for the benefit of each
member of the public at large and to the detriment of Affirmer's heirs and
successors, fully intending that such Waiver shall not be subject to
revocation, rescission, cancellation, termination, or any other legal or
equitable action to disrupt the quiet enjoyment of the Work by the public
as contemplated by Affirmer's express Statement of Purpose.

3. Public License Fallback. Should any part of the Waiver for any reason
be judged legally invalid or ineffective under applicable law, then the
Waiver shall be preserved to the maximum extent permitted taking into
account Affirmer's express Statement of Purpose. In addition, to the
extent the Waiver is so judged Affirmer hereby grants to each affected
person a royalty-free, non transferable, non sublicensable, non exclusive,
irrevocable and unconditional license to exercise Affirmer's Copyright and
Related Rights in the Work (i) in all territories worldwide, (ii) for the
maximum duration provided by applicable law or treaty (including future
time extensions), (iii) in any current or future medium and for any number
of copies, and (iv) for any purpose whatsoever, including without
limitation commercial, advertising or promotional purposes (the
"License"). The License shall be deemed effective as of the date CC0 was
applied by Affirmer to the Work. Should any part of the License for any
reason be judged legally invalid or ineffective under applicable law, such
partial invalidity or ineffectiveness shall not invalidate the remainder
of the License, and in such case Affirmer hereby affirms that he or she
will not (i) exercise any of his or her remaining Copyright and Related
Rights in the Work or (ii) assert any associated claims and causes of
action with respect to the Work, in either case contrary to Affirmer's
express Statement of Purpose.

4. Limitations and Disclaimers.

 a. No trademark or patent rights held by Affirmer are waived, abandoned,
    surrendered, licensed or otherwise affected by this document.
 b. Affirmer offers the Work as-is and makes no representations or
    warranties of any kind concerning the Work, express, implied,
    statutory or otherwise, including without limitation warranties of
    title, merchantability, fitness for a particular purpose, non
    infringement, or the absence of latent or other defects, accuracy, or
    the present or absence of errors, whether or not discoverable, all to
    the greatest extent permissible under applicable law.
 c. Affirmer disclaims responsibility for clearing rights of other persons
    that may apply to the Work or any use thereof, including without
    limitation any person's Copyright and Related Rights in the Work.
    Further, Affirmer disclaims responsibility for obtaining any necessary
    consents, permissions or other rights required for any use of the
    Work.
 d. Affirmer understands and acknowledges that Creative Commons is not a
    party to this document and has no duty or obligation with respect to
    this CC0 or use of the Work.
```

## 5. 保留声明

许可证仅授予其原文明确授予的权利。第三方名称、标识和商标仍归各自权利人所有；MIT 与 CC0 的免责声明分别适用于其覆盖的代码和资源。
