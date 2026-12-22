# 送花委托：两条收花人分支与两封不同回信
# 编辑本文件后运行 node lab/story/tools/build.mjs 即可更新离线网页；无需修改场景代码。
# 剧情中的花束/交付状态只通过 task.* 意图读写唯一任务状态。

=== start ===
? state.phase == "delivered" -> ending-delivered
? state.phase == "holding" -> hub
花店店员：早上好，今天的送花委托花束已经包好了。
花店店员：请从站前长椅乘客和站台候车人中自选一位收花人，把花交到对方手里。
~ task.pickup
花店店员：花束交给你了。两位乘客各有一封不同的回信，交付后不能改选。
-> hub

=== hub ===
花店店员：你想先去见谁？长椅乘客在站前广场，站台候车人在闸口内候车。
* [去站前长椅] -> bench if state.phase != "delivered"
* [去站台候车人] -> platform if state.phase != "delivered"
* [回花店柜台] -> shop
* [查看结局] -> ending if state.phase == "delivered"
-> END

=== shop ===
花店店员：欢迎回来，花束还好吗？
? state.phase == "delivered" -> delivered-shop
? state.phase == "holding" -> shop-holding
-> start

=== shop-holding ===
花店店员：花束已经在你手里了，选好收花人再送出去吧。
* [去站前长椅] -> bench
* [去站台候车人] -> platform
* [回街口] -> hub
-> END

=== delivered-shop ===
花店店员：委托已经完成了。要回看结局吗？
* [查看结局] -> ending
-> END

=== bench ===
? state.phase == "delivered" -> bench-after-delivery
? talked_bench == true -> bench-again
长椅乘客：今天风很舒服，我在等一班去海边的车。
~ set talked_bench
长椅乘客：这棵樱花树开得正好。你手里的花，是要送给谁的呢？
* [把花束交给长椅乘客] -> deliver-bench if state.phase == "holding" && state.accepted
* [先聊聊] -> bench-talk
* [回到街口] -> hub
-> END

=== bench-again ===
长椅乘客：你又来了。想好了吗？
* [把花束交给长椅乘客] -> deliver-bench if state.phase == "holding" && state.accepted
* [先聊聊] -> bench-talk
* [回到街口] -> hub
-> END

=== bench-talk ===
长椅乘客：我在等车的时候，常想起很久以前收到的信。
~ set knows_bench
长椅乘客：如果收到一束花，我会想把这份心情写进回信里。
* [把花束交给长椅乘客] -> deliver-bench if state.phase == "holding"
* [回到街口] -> hub
-> END

=== platform ===
? state.phase == "delivered" -> platform-after-delivery
? talked_platform == true -> platform-again
站台候车人：列车还有一会儿才进站，你也在等车吗？
~ set talked_platform
站台候车人：站台风有点大，不过能看到远处的海。
* [把花束交给站台候车人] -> deliver-platform if state.phase == "holding" && state.accepted
* [先聊聊] -> platform-talk
* [回到街口] -> hub
-> END

=== platform-again ===
站台候车人：你又回到站台了。想好把花交给谁了吗？
* [把花束交给站台候车人] -> deliver-platform if state.phase == "holding" && state.accepted
* [先聊聊] -> platform-talk
* [回到街口] -> hub
-> END

=== platform-talk ===
站台候车人：每次列车进站前，我都会认真听广播。
~ set knows_platform
站台候车人：要是收到花，我想把等车时的心情写进回信。
* [把花束交给站台候车人] -> deliver-platform if state.phase == "holding"
* [回到街口] -> hub
-> END

=== deliver-bench ===
~ task.deliver("bench")
? state.phase == "delivered" && state.recipient == "bench" -> bench-letter
花店店员：这束花没能交出去，或许可以换一种方式表达。
-> ending

=== deliver-platform ===
~ task.deliver("platform")
? state.phase == "delivered" && state.recipient == "platform" -> platform-letter
花店店员：这束花没能交出去，或许可以换一种方式表达。
-> ending

=== bench-letter ===
长椅乘客：谢谢你，这束花让我想起很久以前收到的信。
长椅乘客：请带这封回信给花店——愿你等的那班车，带着樱花准时到站。
-> ending-delivered

=== platform-letter ===
站台候车人：谢谢你，花束让等车的时光变得很温柔。
站台候车人：请带这封回信给花店——愿你在下一班车进站前，刚好赶上想见的人。
-> ending-delivered

=== bench-after-delivery ===
? state.recipient == "bench" -> bench-letter-seen
长椅乘客：花已经送给站台那位了吗？没关系，替我向对方问好。
-> ending-delivered

=== bench-letter-seen ===
长椅乘客：回信你已经读过了，愿你一路顺利。
-> ending-delivered

=== platform-after-delivery ===
? state.recipient == "platform" -> platform-letter-seen
站台候车人：花已经送给长椅那位了吗？替我向对方问好。
-> ending-delivered

=== platform-letter-seen ===
站台候车人：回信你已经读过了，列车快进站了。
-> ending-delivered

=== ending ===
? state.phase == "delivered" -> ending-delivered
花束还在你手里，委托尚未完成。
-> END

=== ending-delivered ===
委托完成：花束已经交到选定的收花人手中，回信也已送达花店。
-> END
