# Mixly HAL 板卡 · STM32F413

给 [Mixly 3](https://mixly.org/) 加一块 **STM32F413（NUCLEO-F413ZH）** 板卡，积木生成的是 **STM32 HAL 库 C 代码**，不是 Arduino 代码。

配套一个干净的 CubeMX 模板工程（引脚/时钟/中断都配好），积木只写应用逻辑，底层交给 CubeMX。

```
积木  ──►  Core/Src/main.c 的 USER CODE 区（或 app.c）  ──►  CMake / Keil  ──►  烧录
```

## 积木

55 种积木，7 个分类：

| 分类 | 内容 |
|---|---|
| **灯** | 灯 LD1/LD2/LD3 亮灭、三灯全亮灭、PWM 占空比、**呼吸灯**（一个来回 N 秒） |
| **按键** | USER 键被按下、USER 键中断时执行（带两级去抖） |
| **定时** | 延时 ms / µs、**每 n 毫秒**（布尔）、**每 n 毫秒执行**（容器）、**状态机**（按持续时间切换状态） |
| **串口** | 打印 / 打印数值 / 打印文本+数值、可用字节数、收到字符、**字符不在白名单里**、最后的字节、收到字符串、有新的一行 |
| **定时器中断** | 定时器每 n 毫秒中断一次、定时器中断次数、定时器中断时执行 |
| **初始化** | 上电执行一次 |
| 控制 | if / while / for / switch / do-while / break / 结束程序 / 软复位 / 开中断 / 关中断 |
| 数学 | 数字、四则（含取余）、位运算、三角函数、取整、最大最小、constrain、map、random |
| 逻辑 | 比较、与或、取反、布尔、null |
| 数组 | 一维/二维 C 数组声明、读写、长度、遍历 |
| 变量 / 函数 | 复用 Mixly 原生积木（生成标准 C） |

几个设计上的取舍：

- **没有「文本」分类**：Arduino 的文本积木依赖 `String` 类，HAL 工程里没有；需要动态文本用「串口打印 文本 + 数值」。
- **无阻塞延时**：「每 n 毫秒执行」是容器型定时器，到点才执行里面的积木，主循环不会被卡住，按键/串口照常响应。
- **按键中断自带两级去抖**：50 ms 时间窗 + 「松开后才重新允许中断」的状态机，一次按下只算一次。

## 时序控制：三种非阻塞写法

都不占用 CPU、不阻塞主循环，按键和串口随时能响应。

**1. 周期触发（布尔）**：`每 500 毫秒` → 放在 `如果` 里做条件

**2. 周期执行（容器）**：`每 500 毫秒执行 { ... }` → 到点才跑里面的积木

**3. 状态机**：`状态机 [state]：状态 0 持续 5000 毫秒 → 切到 1`

适合「绿 5 s → 蓝 1 s → 红 5 s」这类按顺序持续的场景。变量名**直接填英文**（如 `state`），每条转移一行：

```
状态机 state：状态 0 持续 5000 毫秒 → 切到 1
状态机 state：状态 1 持续 1000 毫秒 → 切到 2
状态机 state：状态 2 持续 5000 毫秒 → 切到 0

如果 state = 0 → LD1 亮、LD2 灭、LD3 灭
如果 state = 1 → LD1 灭、LD2 亮、LD3 灭
如果 state = 2 → LD1 灭、LD2 灭、LD3 亮
```

生成的代码：

```c
static uint32_t hal_sm_state_t0 = 0;
static int      hal_sm_state_started = 0;
static void hal_sm_state(int cur, int want, uint32_t dur_ms, int next, volatile int *state)
{
    if (cur != want)                    { return; }                 /* 不是这个状态，不管 */
    if (!hal_sm_state_started)          { hal_sm_state_t0 = HAL_GetTick(); hal_sm_state_started = 1; return; }
    if (HAL_GetTick() - hal_sm_state_t0 >= dur_ms) {
        *state = next;
        hal_sm_state_t0 = HAL_GetTick();
    }
}
...
hal_sm_state(state, 0, 5000UL, 1, &state);
hal_sm_state(state, 1, 1000UL, 2, &state);
hal_sm_state(state, 2, 5000UL, 0, &state);
```

同一轮主循环里所有转移都会被检查，只有「当前状态匹配且时间到」的那条会切换，切换后重置计时起点。

状态变量**不需要手动声明**：生成器会自动补 `volatile int state = 0;`。如果你在「变量 → 声明」里也建了同名变量，则沿用你的声明，不会重复定义（变量名要填一样的英文，别用中文）。

> 变量下拉里的「新建」在这套环境里点了没反应——Mixly 用 `window.prompt` 弹输入框，而 Electron 没有实现 `prompt()`。所以这块积木改成了文本输入，绕开变量系统。

**4. 呼吸灯**：`灯 [LD3] 呼吸，一个来回 [2] 秒`

占空比 0 → 1000 → 0 往复，200 步走完一个来回，只比较 `HAL_GetTick()`，不阻塞。生成的代码：

```c
/* 呼吸灯：一个来回 2 秒（非阻塞） */
{
    static uint32_t s_bt = 0;
    static int s_duty = 0;
    static int s_dir = 10;
    uint32_t s_now = HAL_GetTick();
    uint32_t s_step = (uint32_t)(((2) * 1000) / 200);
    if ((uint32_t)(s_now - s_bt) >= s_step) {
        s_bt = s_now;
        s_duty += s_dir;
        if (s_duty >= 1000) { s_duty = 1000; s_dir = -s_dir; }
        if (s_duty <= 0)    { s_duty = 0;    s_dir = -s_dir; }
        __HAL_TIM_SET_COMPARE(&htim12, TIM_CHANNEL_1, s_duty);
    }
}
```

状态放在花括号内的 `static` 里，所以一个工程里放多个呼吸灯互不干扰。周期填 0.5–10 之间比较合适；离开该模式时记得用「三灯全灭」把灯关掉（呼吸块本身不会复位占空比）。

**串口非法字符**：`串口字符不在 [RG!] 里`

白名单判断——收到的字节不在这几个字符中就为真。回车、换行自动排除（不算非法），所以串口助手勾了「发送新行」也不会误报。

```c
if (s_serial_last >= 0 && s_serial_last != 13 && s_serial_last != 10
    && strchr("RG!", s_serial_last) == NULL) {
    printf("invalid cmd\r\n");
}
```

典型用法（先读、再判）：

```
如果 串口可用字节数 > 0
    如果 串口收到字符 "R" → mode = 1
    否则如果 串口收到字符 "G" → mode = 2
    否则如果 串口收到字符 "!" → mode = 3
    否则如果 串口字符不在 "RG!" 里 → 串口打印 "invalid cmd"
```

## 安装

### 方式 A：直接用打包好的产物（推荐）

把 `dist/hal_stm32f413/` 整个目录复制到：

```
<Mixly 安装目录>/resources/app/src/boards/default/hal_stm32f413/
```

重启 Mixly，板卡列表里会出现 **STM32F413 (HAL)**。

### 方式 B：从源码构建

```bash
cd src
npm install
npx webpack --config=webpack.prod.js
```

产物会输出到 `<仓库>/../default/hal_stm32f413/`（按 `webpack.common.js` 里的相对规则），再把目录拷到 Mixly 的 `boards/default/` 下。

> 构建时若遇到 `[safe-delete] SAFE_DELETE_BULK_GUARD_ERROR`，是某些沙箱/安全软件拦了 webpack 的 `clean` 步骤，先手动清空输出目录，或用 `env -u NODE_OPTIONS` 再跑。

## 在 CubeMX 里配出模板工程

以下是这块板卡期望的硬件配置，**照着配一遍就行**，配完之后不用再动 CubeMX。

### 1. 新建工程

- MCU：`STM32F413ZHTx`（NUCLEO-F413ZH 板载 STM32F413ZHT6，选 `STM32F413Z(G-H)Tx` 亦可）
- 或用 Board Selector 选 `NUCLEO-F413ZH`

### 2. System Core → RCC

| 项 | 值 |
|---|---|
| High Speed Clock (HSE) | **BYPASS Clock Source** |

NUCLEO 板的 HSE 是 ST-Link 的 MCO 输出的 8 MHz，所以选 BYPASS（不是 Crystal/Ceramic Resonator）。

### 3. Clock Configuration

| 项 | 值 |
|---|---|
| Input frequency | 8 MHz |
| PLL Source | HSE |
| PLLM | 8（→ 1 MHz VCO 输入） |
| PLLN | 384 |
| PLLP | 4（→ SYSCLK 96 MHz） |
| PLLQ | 8（→ 48 MHz，给 USB） |
| SYSCLK | 96 MHz |
| AHB Prescaler | 1（HCLK 96 MHz） |
| APB1 Prescaler | 2（48 MHz） |
| APB2 Prescaler | 1（96 MHz） |

> 定时器时钟都是 96 MHz（APB1 定时器 ×2）。

### 4. GPIO 与复用

| 引脚 | 功能 | 说明 |
|---|---|---|
| **PB0** | `TIM3_CH3`（PWM Generation3 CH3） | 灯 LD1 |
| **PB7** | `TIM4_CH2`（PWM Generation2 CH2） | 灯 LD2 |
| **PB14** | `TIM12_CH1`（PWM Generation1 CH1） | 灯 LD3 |
| **PC13** | `GPIO_EXTI13`，Mode = *External Interrupt Mode with Rising edge trigger*，Pull = *No pull*，User Label = `USER_Btn` | 板上有下拉，按下为高 |
| **PD8** | `USART3_TX`（AF7） | ST-Link 虚拟串口 |
| **PD9** | `USART3_RX`（AF7） | ST-Link 虚拟串口 |

> 三盏灯必须走 PWM 通道，不能配成普通 GPIO 输出——积木是用 `__HAL_TIM_SET_COMPARE` 点灯的，占空比 0 灭、1000 常亮。

### 5. Timers

**TIM3 / TIM4 / TIM12**（三路 PWM，参数完全一致）：

| 项 | 值 |
|---|---|
| Clock Source | Internal Clock |
| Channel x | PWM Generation CHx |
| Prescaler (PSC) | 95 |
| Counter Period (ARR) | 999 |
| Auto-reload preload | Enable |

→ 96 MHz ÷ 96 ÷ 1000 = **1 kHz PWM**，占空比分辨率 0–1000。

**TIM7**（系统节拍，给「定时器每 n 毫秒」和中断计数用）：

| 项 | 值 |
|---|---|
| Clock Source | Internal Clock |
| Prescaler (PSC) | 9599 |
| Counter Period (ARR) | 99 |

→ 96 MHz ÷ 9600 ÷ 100 = 100 Hz，即 **10 ms 一次中断**。

### 6. Connectivity → USART3

| 项 | 值 |
|---|---|
| Mode | Asynchronous |
| Baud Rate | 115200 |
| Word Length | 8 Bits |
| Parity | None |
| Stop Bits | 1 |

> 这是 ST-Link 的虚拟串口（COM 口），printf 就打到它上面。

### 7. NVIC

| 中断 | 状态 |
|---|---|
| TIM7 global interrupt | Enabled |
| EXTI line[15:10] interrupts | Enabled |
| Priority Group | 4 bits |

⚠️ **TIM7 / EXTI 的抢占优先级不要高于 SysTick（别填 0 以外的更高值）**，也不要在中断里调用 `HAL_Delay()`——`HAL_Delay` 依赖 SysTick，而 SysTick 无法抢占更高优先级的中断，会死等卡住整块板子。

### 8. Project Manager

| 项 | 值 |
|---|---|
| Toolchain / IDE | **CMake**（配合一键脚本）或 **MDK-ARM V5**（Keil） |
| Application Structure | Advanced |
| **Generate peripheral initialization as a pair of '.c/.h' files per peripheral** | **必须勾选** |
| Keep User Code when re-generating | 勾选 |
| Minimum Stack Size | `0x400` |
| Minimum Heap Size | `0x200` |

> 第二条很关键：不勾的话 `gpio.c / tim.c / usart.c` 全塞进 `main.c`，之后切 Keil 会缺文件、链接报一堆 `undefined symbol MX_xxx_Init`。

### 9. 生成之后

**走 CMake（面板一键编译烧录）：**

```bash
cmake --preset Debug
cmake --build build/Debug
```

如果是 CMake 工具链，CubeMX 每次生成都会把链接脚本里的 4 处标识符弄丢（`_estack = ORIGIN() + LENGTH()`、`} > AT> FLASH` 等），表现为一堆 `undefined reference to _estack`。生成后修一下：

```powershell
$ld = Get-ChildItem . -Filter '*_FLASH.ld' | Select-Object -First 1
$t = Get-Content -Raw $ld
$t = $t -replace '_estack\s*=\s*ORIGIN\(\)\s*\+\s*LENGTH\(\);', '_estack = ORIGIN(RAM) + LENGTH(RAM);'
$t = $t -replace '\}\s*>\s*AT>\s*FLASH', '} >RAM AT> FLASH'
$t = $t -replace '(?m)^(\s*)\}\s*>\s*$', '$1} >RAM'
Set-Content -Path $ld -Value $t -NoNewline
```

**走 Keil：**

1. `Options for Target → Target → Code Generation` 选 **ARM Compiler 6**（工程 XML 里是 `<uAC6>1</uAC6>`，CubeMX 会写成 0）
2. 勾 **Use MicroLIB**（printf 走 `fputc` 需要它）
3. 改了这两项之后**必须 Rebuild All**——启动文件 `startup_xxx.s` 里 `__MICROLIB` 决定导出 `__initial_sp` 还是 `__user_initial_stackheap`，增量编译不会重编它，会出现 `L6218E: Undefined symbol __initial_sp`，然后 `.axf` 生成失败、刷写报 `Could not load file 'temp\temp.axf'`
4. 工程文件列表里如果缺 `Core/Src/app.c`，手动加进去（只在用 app.c 模式时需要）

## 生成代码约定

积木生成的代码通过两种方式落到工程里（Mixly 面板的两个按钮）：

| 模式 | 落点 | 适合 |
|---|---|---|
| **main.c 模式** | 分 5 段插入 `main.c` 的 USER CODE 区 | 交单文件作业；CubeMX 重新生成也不丢（都在 USER CODE 内） |
| **app.c 模式** | 整份写进 `Core/Src/app.c`，main.c 只留 `app_init(); app_loop();` | 想手改 main.c 时不冲突 |

代码里约定好的接口：

| 接口 | 位置 |
|---|---|
| `app_init()` / `app_loop()` | app.c 模式由 main.c 调用 |
| `HAL_TIM_PeriodElapsedCallback` | TIM7 中断体（`s_tick_ms` 每 10 ms +10） |
| `HAL_GPIO_EXTI_Callback` | USER 键中断体，PC13 上升沿，含两级去抖 |
| `printf` 重定向 | GCC 用 `_write`，Keil 用 `fputc`（`#if defined(__ARMCC_VERSION)` 自动切换） |
| 串口接收 | `hal_serial_task()` 每轮主循环轮询，字符级 / 整行级两套，**不要混用** |

## 可选的 Mixly 内面板

`src/origin/tools/hal_tools.js` 会在 Mixly 右下角加一个浮动面板：新建工程 / 打开工程 / 写入 main.c / 写入 app.c / 编译+烧录。

它是**可选**的，而且路径写死，用之前先改文件顶部：

```js
var TEMPLATE = 'D:\\fz\\stm32\\temp';      // 干净的 CubeMX 模板工程
var PROJECTS_ROOT = 'D:\\fz\\stm32';       // 新建工程放这里
```

删掉 `index.xml` 末尾的 `<script src=tools/hal_tools.js>` 就能彻底关掉面板，不影响积木功能。

## 已知限制

- 只做了 USART3 一路串口；ADC / I2C / SPI / 输入捕获还没有积木
- PWM 固定 1 kHz；改频率需要改 CubeMX 的 PSC/ARR（或代码里 `__HAL_TIM_SET_PRESCALER`）
- 串口字符串命令必须**带回车或换行**才会被按行结算
- 中断里不要放延时积木
- 「文本」分类缺失（HAL 没有 `String` 类）

## 许可

MIT
