# 移植代码的许可声明（LICENSE for ported code）

本仓库的以下部分移植自 [yyds8170-ctrl/webgl-christmas-tree](https://github.com/yyds8170-ctrl/webgl-christmas-tree)，
该上游项目采用 PolyForm Noncommercial 1.0.0 许可协议，完整条款如下（与上游 LICENSE 一致）：

移植来源清单：
- src/personal.js —— URL 参数解析（readURL）与默认信文案（LETTER_DEF）
- src/letter.js —— 「一封信」信封/信纸 DOM 结构、CSS 与开信状态机
- src/calendar.js —— 农历/节气/节日数据表与换算（上游自述其农历数据源自 MIT 的 jjonline/calendar.js）
- src/town.js —— 雪夜小镇粒子生成（Phase 2）
- src/stage.js —— 夜空背景 shader（极光/月晕/远山/冰湖/星野，整体移植后按 vUv 重构坐标、接入主题色与轨道相机视差）
- src/fireworks.js —— 菊花串珠爆发结构（金角放射 × 串珠光轨 × 白色亮蕊头）
- src/theme.js —— 六套预设主题的专属夜空色表（移植自上游对应主题的 skyTint/极光三色）
- src/clip.js —— 竖屏分享短片录制器（Phase 3）
- src/music.js —— 音乐盒曲目谱（Phase 3，仅音符数据）

本仓库其余部分仍为 MIT 许可（见 LICENSE）。 PolyForm Noncommercial 仅约束上表所列移植部分：
可自由使用、修改与再分发于非商业用途，禁止商业使用。

---

# PolyForm Noncommercial License 1.0.0

<https://polyformproject.org/licenses/noncommercial/1.0.0>

PolyForm Noncommercial License 1.0.0

<https://polyformproject.org/licenses/noncommercial/1.0.0>

## Acceptance

In order to get any license under these terms, you must agree to them as both strict obligations and conditions to all your licenses.

## Copyright License

The licensor grants you a copyright license for the software to do everything you might do with the software that would otherwise infringe the licensor's copyright in it for any permitted purpose. However, you may only distribute the software according to [Distribution License](#distribution-license) and make changes or new works based on the software according to [Changes and New Works License](#changes-and-new-works-license).

## Distribution License

The licensor grants you an additional copyright license to distribute copies of the software. Your license to distribute covers distributing the software with changes and new works permitted by [Changes and New Works License](#changes-and-new-works-license).

## Notices

You must ensure that anyone who gets a copy of any part of the software from you also gets a copy of these terms or the URL for them above, as well as copies of any plain-text lines beginning with `Required Notice:` that the licensor provided with the software. For example:

> Required Notice: Copyright Yoyodyne, Inc. (http://example.com)

## Changes and New Works License

The licensor grants you an additional copyright license to make changes and new works based on the software for any permitted purpose.

## Patent License

The licensor grants you a patent license for the software that covers patent claims the licensor can license, or becomes able to license, that you would infringe by using the software.

## Noncommercial Purposes

Any noncommercial purpose is a permitted purpose.

## Personal Uses

Personal use for research, experiment, and testing for the benefit of public knowledge, personal study, private entertainment, hobby projects, amateur pursuits, or religious observance, without any anticipated commercial application, is use for a permitted purpose.

## Noncommercial Organizations

Use by any charitable organization, educational institution, public research organization, public safety or health organization, environmental protection organization, or government institution is use for a permitted purpose regardless of the source of funding or obligations resulting from the funding.

## Fair Use

You may have "fair use" rights for the software under the law. These terms do not limit them.

## No Other Rights

These terms do not allow you to sublicense or transfer any of your licenses to anyone else, or prevent the licensor from granting licenses to anyone else. These terms do not imply any other licenses.

## Patent Defense

If you make any written claim that the software infringes or contributes to infringement of any patent, your patent license for the software granted under these terms ends immediately. If your company makes such a claim, your patent license ends immediately for work on behalf of your company.

## Violations

The first time you are notified in writing that you have violated any of these terms, or done anything with the software not covered by your licenses, your licenses can nonetheless continue if you come into full compliance with these terms, and take practical steps to correct past violations, within 32 days of receiving notice. Otherwise, all your licenses end immediately.

## No Liability

***As far as the law allows, the software comes as is, without any warranty or condition, and the licensor will not be liable to you for any damages arising out of these terms or the use or nature of the software, under any kind of legal claim.***

## Definitions

The *licensor* is the individual or entity offering these terms, and the *software* is the software the licensor makes available under these terms.

*You* refers to the individual or entity agreeing to these terms.

*Your company* is any legal entity, sole proprietorship, or other kind of organization that you work for, plus all organizations that have control over, are under the control of, or are under common control with that organization. *Control* means ownership of substantially all the assets of an entity, or the power to direct its management and policies by vote, contract, or otherwise. Control can be direct or indirect.

*Your licenses* are all the licenses granted to you for the software under these terms.

*Use* means anything you do with the software requiring one of your licenses.

---

Required Notice: Copyright 2026 yyds8170-ctrl (https://github.com/yyds8170-ctrl)
