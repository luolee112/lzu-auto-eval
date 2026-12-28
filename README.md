# 兰大自动评教 (lzu-auto-eval)

自动完成兰州大学评教任务，适配新评教入口 https://jwqe.lzu.edu.cn/hjjss 。

## 安装

1. 浏览器安装 [Tampermonkey](https://www.tampermonkey.net/)（油猴）或 [ScriptCat](https://scriptcat.org/)（脚本猫）扩展；
2. 从下面任一地址安装本脚本：
   - Greasy Fork（油猴）：https://greasyfork.org/zh-CN/scripts/613383
   - 脚本猫（ScriptCat）：https://scriptcat.org/zh-CN/script-show-page/9896
   - GitHub 直装：https://raw.githubusercontent.com/luolee112/lzu-auto-eval/main/lzu-auto-eval.user.js
3. 打开教务系统评教页面（jwqe.lzu.edu.cn），右上角会出现橙色「自动评教」按钮。

## 使用

- 点击右上角橙色「自动评教」按钮，脚本会自动逐门课程、逐位教师完成打分与提交；
- 运行中再次点击按钮可停止；结束后弹窗显示本次提交数量；
- 右上角黑色日志框可点击复制，方便反馈问题。

## 说明

- 选择题默认选第一个选项（最后一题若有多项则选第二个），问答题默认填「课堂氛围很好，老师很认真」/「无」，可修改脚本开头的 `COMMENT_1`、`COMMENT_2` 常量；
- 已评过的教师记录在 sessionStorage，刷新页面后可继续未完成的课程；
- 仅在本机浏览器内运行，不上传任何数据。

## 免责声明

本脚本仅供学习交流，请遵守学校相关规定，评教结果请自行负责。

## License

[GPL-3.0-or-later](https://www.gnu.org/licenses/gpl-3.0.html)
