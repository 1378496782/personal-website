---
title: 给眼睛装个闹钟：45 行 bash 搞定 20-20-20 护眼提醒
published: 2026-12-01
description: "每天对着电脑，想让眼睛每 20 分钟歇一次。最后没装任何软件：macOS 自带的 launchd 加一段 45 行的 bash 脚本就够了。记录选型思路、首跑不落盘导致永远不提醒的那个坑，和一个最容易想错的计时细节。"
tags: ["macOS", "效率", "bash"]
category: 分享
draft: false
image: "./cover.jpg"
imagePosition: "55% 45%"
---

我每天上班都在电脑跟前，眼睛得保护好。最近给自己装了个「闹钟」，按时提醒眼睛休息。折腾一圈下来没装任何第三方软件——macOS 自带的 launchd，加一段 45 行的 bash 脚本，就够了。

这篇把选型、实现原理和踩过的坑都记下来。想直接抄作业的，可以拉到最后一节。

## 一、20-20-20 到底在护什么

规则很简单：**每 20 分钟，看 20 英尺（约 6 米）以外的东西，看 20 秒。**

查了一圈之后我的理解是，「三个 20」这几个数字本身没什么硬证据，真正起作用的是两件事：

- **定时远眺**，让一直紧绷的睫状肌放松下来；
- **趁这几秒有意识地多眨眼**。盯屏幕时眨眼次数会明显变少，干涩和酸胀大半是这么来的。

另外两点得说清楚。看屏幕不会造成永久性损伤，但视疲劳和干眼是真实的。20-20-20 也不是全部，有三件事比提醒更基础：屏幕离眼睛 50–70 cm，顶部和视线齐平或略低；别关着灯盯屏幕；如果经常眼酸、头痛、看东西发糊，先去验光——近视散光没矫正是视疲劳的常见原因，提醒补不了这个。

## 二、选型：三种做法，我选了最轻的

动手前先想清楚一件事：护眼提醒这东西，**要难以忽略，但不能烦到想关掉**。一烦，卸载只是时间问题。

摆在前面的有三条路：

| 形式 | 效果 | 代价 |
| --- | --- | --- |
| 系统通知（launchd 定时） | 最轻，不装任何软件 | 一忙就划过去了，没什么「强制感」 |
| 现成应用（如开源的 Stretchly） | 全屏遮罩倒计时、离开自动重置、免打扰都有，零维护 | Electron 应用，常驻一两百 MB 内存 |
| 自己写菜单栏小程序 | 同样的遮罩倒计时，可以按习惯定制 | 初版没人打磨，边角问题得自己补 |

AI 当时的建议是先装 Stretchly，跑五分钟就能看出这个习惯能不能坚持。我最后还是选了最轻的通知版，理由很实际：零第三方软件、只用系统自带的东西、随时能删。先让它跑起来，坚持得下来再谈定制。

## 三、它是怎么工作的

整套东西只有三样：一个脚本、一个 LaunchAgent、一个状态文件。

![它的全部家当：一个定时器、一段脚本、一个状态文件](./how-it-works.svg)

launchd 每 60 秒把脚本叫醒一次。脚本只做一件事：检查「连续用电脑够不够 20 分钟」，够了就发一条带提示音的系统通知，然后退出。它不常驻，跑完就没了，唯一的「记忆」是状态文件里的两个数——本轮计时的起点，以及人是不是正在休息。

LaunchAgent 是个很短的 plist，意思就是「每 60 秒跑一次这个脚本，开机自启」：

```xml title="local.eyecare.202020.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>local.eyecare.202020</string>
	<key>ProgramArguments</key>
	<array>
		<string>/bin/bash</string>
		<string>/Users/你的用户名/Library/Application Support/EyeCare2020/eyecare.sh</string>
	</array>
	<key>StartInterval</key>
	<integer>60</integer>
	<key>RunAtLoad</key>
	<true/>
	<key>StandardOutPath</key>
	<string>/Users/你的用户名/Library/Logs/EyeCare2020.log</string>
	<key>StandardErrorPath</key>
	<string>/Users/你的用户名/Library/Logs/EyeCare2020.log</string>
</dict>
</plist>
```

两个细节：plist 里必须写绝对路径，launchd 不展开 `~`，把「你的用户名」换成你自己的；通知是通过 `osascript` 发的，所以它在系统设置里归在「脚本编辑器」名下，后面会用到。

脚本本体 45 行，全部贴在这里：

```bash title="eyecare.sh"
#!/bin/bash
# 20-20-20 护眼提醒：连续用电脑满 20 分钟，发一条系统通知，提醒看 6 米外 20 秒。
# 由 launchd 每 60 秒调一次：~/Library/LaunchAgents/local.eyecare.202020.plist
# 键鼠静止超过 AWAY 秒视为在休息，回来后从 0 重新计时。

INTERVAL=${INTERVAL:-1200}   # 连续用电脑多久提醒一次（秒）
AWAY=${AWAY:-120}            # 键鼠静止多久算在休息（秒）

DIR="$HOME/Library/Application Support/EyeCare2020"
STATE=${STATE:-$DIR/since}   # 本轮计时起点（epoch 秒）和是否在休息（0/1）
LOG="$HOME/Library/Logs/EyeCare2020.log"

now=$(date +%s)
# 距上一次键鼠动作过了多少秒；读不到就当作 0
idle=$(ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF / 1000000000); exit}')
case "$idle" in ''|*[!0-9]*) idle=0 ;; esac

# 读不出起点（第一次运行、文件坏了、时间被往回拨）就从头计并落盘；
# 不落盘的话每次都从头计，永远不会提醒
since=$now; away=0
if ! { [ -s "$STATE" ] && read -r since away < "$STATE" && [ "$since" -le "$now" ] 2>/dev/null; }; then
  since=$now; away=0
  echo "$since 0" > "$STATE" || exit 1
fi
[ "$away" = 1 ] || away=0

if [ "$idle" -ge "$AWAY" ]; then
  # 人在休息：记一下，回来后从 0 重新计
  [ "$away" = 1 ] || echo "$now 1" > "$STATE"
  exit 0
fi
if [ "$away" = 1 ]; then
  # 刚回来：从 0 重新计，这一轮不提醒
  since=$now; away=0
  echo "$since 0" > "$STATE"
  exit 0
fi

[ $((now - since)) -lt "$INTERVAL" ] && exit 0

echo "$now 0" > "$STATE" || exit 1
# launchd 环境里没有 LANG，不指定 UTF-8 的话中文会乱码
LANG=${LANG:-en_US.UTF-8} /usr/bin/osascript -e \
  'display notification "看 6 米外，眨眼 20 秒 👀" with title "20-20-20 护眼" subtitle "该让眼睛歇一下了" sound name "Glass"'
echo "$(date '+%Y-%m-%d %H:%M:%S') 已提醒" >> "$LOG"
```

顶部两个参数可以按习惯改：`INTERVAL` 是连续用多久提醒一次，默认 1200 秒；`AWAY` 是键鼠静止多久算在休息，默认 120 秒。

## 四、每分钟醒来，只做几步判断

![每 60 秒醒来一次，只做这几步判断](./flow.svg)

按顺序过一遍：

1. **读状态文件。** 读不出来——第一次运行、文件坏了、时间被往回拨——就把起点设为现在，马上写盘。
2. **键鼠静止满 2 分钟了吗？** 满了说明人在休息（看视频、开会时长时间不动鼠标也算），记一下，退出。不提醒，也不攒着。
3. **刚回来吗？** 上一轮还标着「在休息」，这一轮人回来了：起点设为现在，退出。这一轮不提醒，从 0 开始计。
4. **满 20 分钟了吗？** 没满就退出，等下一分钟。满了就发通知，同时把起点重置为现在。

图上两个橙色的「坑」，就是接下来要说的。

## 五、踩的坑

**坑①：测试全过，上线就哑。**

脚本写完先做了逻辑测试，五种情况全部符合预期：首跑落盘、未满 20 分钟不发、静止进入休息、刚回来不提醒、状态文件损坏重置。结果加载成 LaunchAgent 之后，状态文件一直没生成。

原因是第一次运行时人正在用电脑，脚本在这个分支里没把起点写进文件。起点只活在内存里，进程一退出就没了。于是每一分钟都从 0 开始计，永远凑不满 20 分钟，**永远不会提醒**。更隐蔽的是，退出码还是 0——任务「成功」了，其实什么都没干。

修法就是流程图里那条「读不出来就从头计，并立刻写盘」。教训有两句：**没有常驻进程的设计里，只放在内存里的状态等于不存在**；**测试用例里写了「首跑」，不等于真的从零跑过一遍**，交给 launchd 的第一次运行才是真的首跑。

**坑②：「刚回来」那一轮多发了一条。**

测试时为了不用真等 20 分钟，我把 `INTERVAL` 临时设成了 0。结果「刚回来」那个分支把起点设成现在之后没有就此退出，而是接着往下走到了「满 20 分钟了吗」这一步——0 ≥ 0，又发了一条通知。正式运行时间隔是 1200 秒，不会真触发，但这个分支的语义就该是「这一轮不提醒」，所以让它直接退出。

**坑③：改通知样式，绕了远路。**

默认的通知是横幅，5 秒左右就消失，一忙就错过，我想改成常驻的。第一反应是直接改偏好文件 `com.apple.ncprefs`：先备份，结果发现「脚本编辑器」在里面根本没有条目（所以走的是系统默认）；参照其他 app 手工加了一条，重启通知进程，发测试通知，10 秒后截图——已经没了，无效。用备份恢复原样，老老实实打开「系统设置 → 通知 → 脚本编辑器」，才发现 macOS 26 里这一项叫「提醒样式」，两个选项是「临时」和「持续」。选「持续」，再发一条，10 秒后还挂在右上角。

教训：**系统设置这类东西，走界面。** 猜偏好文件里的位编码，纯属浪费时间。

## 六、几个我一开始也没想明白的问题

**第二个 20 分钟，是从点关闭通知之后开始算的吗？**

不是。**计时在通知弹出的那一刻就重置了**，跟什么时候点关闭无关。脚本发完通知就退出了，它根本不知道你点没点关闭——那是通知中心的事，脚本够不着。所以通知挂 5 秒还是挂半小时，都不影响下一轮。

![一轮 20 分钟是怎么算的](./timeline.svg)

**为什么实际间隔是 20~21 分钟，不是整 20？**

因为脚本每 60 秒才醒一次。满 20 分钟的那一刻它多半在睡觉，要等下一次醒来才发现，所以会晚 0 到 60 秒。日志里头两条真正的提醒是 14:37:35 和 14:57:36，隔了 20 分 01 秒。

**看视频、开会的时候会提醒吗？**

不会。长时间不动鼠标会被算成「在休息」。这是个取舍：宁可漏提醒，也不在你开会投屏的时候弹通知。真不想被打扰，开系统的勿扰或专注模式就行。

## 七、想抄的话

不需要装任何东西，三步：

1. 把上面两段代码分别存成 `~/Library/Application Support/EyeCare2020/eyecare.sh`（记得 `chmod +x`）和 `~/Library/LaunchAgents/local.eyecare.202020.plist`，plist 里的路径改成你自己的。
2. 加载：`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.eyecare.202020.plist`
3. 想立刻看效果：`INTERVAL=0 bash ~/Library/Application\ Support/EyeCare2020/eyecare.sh`。`INTERVAL=0` 是把「满 20 分钟才提醒」临时改成「立刻提醒」，只影响这一次，计时也从这次重新开始。

平时用得上的几条：

- **改间隔或静止阈值**：脚本顶部的 `INTERVAL`、`AWAY`，改完下一次运行自动生效
- **暂停**：`launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/local.eyecare.202020.plist`，恢复就再执行一次第 2 步
- **彻底卸载**：先 bootout，再删掉 plist 和 `~/Library/Application Support/EyeCare2020/`
- **看提醒历史**：`~/Library/Logs/EyeCare2020.log`

## 写在最后

装上之后它就一直安安静静的：该提醒的时候提醒，我离开的时候不吵。不过说到底，提醒只是把决定权交还给当下的我。弹一条通知很容易，难的是那 20 秒真的抬头，看向窗外。
