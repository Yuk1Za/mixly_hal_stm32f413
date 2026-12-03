/**
 * HAL 代码生成器
 *
 * 继承 ArduinoGenerator，只重写 finish()：
 *   - 控制/数学/变量/文本/数组这些积木的生成器直接复用（它们产出纯 C）
 *   - 硬件类积木由 generators/hal.js 覆盖
 *
 * 输出目标：Core/Src/app.c（整份覆盖），main.c 里只调用 app_init()/app_loop()
 */
import { ArduinoGenerator } from '@mixly/arduino';

export class HalGenerator extends ArduinoGenerator {
    constructor(name) {
        super(name ?? 'HAL');
        this.timer_isr_body_ = '';
        this.exti_isr_body_ = '';
    }

    init() {
        super.init();
        /* 每次重新生成都要清空，否则上一次的中断体残留 */
        this.timer_isr_body_ = '';
        this.exti_isr_body_ = '';
        this.needSerialLine_ = false;
    }

    /* 定时器中断体由 blocks 侧调用 generator.statementToCode 得到后存到这里 */
    setTimerIsr(body) {
        this.timer_isr_body_ = body || '';
    }

    /* USER 键 EXTI 中断体 */
    setExtiIsr(body) {
        this.exti_isr_body_ = body || '';
    }

    /* 把生成内容拆成 5 段，供 main.c 模式按 USER CODE 标记分别插入 */
    _parts(code) {
        var definitions = [];
        for (var key in this.definitions_) {
            definitions.push(this.definitions_[key]);
        }

        var setups = [];
        for (var key2 in this.setups_) {
            setups.push(this.setups_[key2]);
        }

        var indent = (text) => {
            var lines = text.split('\n').filter((l) => l.trim().length);
            /* 必须保留行尾换行，否则右花括号会粘到最后一条语句后面（";}"） */
            return lines.length ? lines.map((l) => '    ' + l).join('\n') + '\n' : '';
        };

        var includes = '';
        includes += '#include <stdio.h>\n';
        includes += '#include <stdlib.h>\n';
        includes += '#include <string.h>\n';
        includes += '#include <stdbool.h>\n';
        includes += '#include <math.h>\n';

        /* Arduino 的 constrain/map/random 在 HAL 里没有，补一层等价实现，
           这样“数学”分类里的积木生成的代码能直接编过 */
        var defs = '';
        defs += '/* ---- Mixly 兼容层：Arduino 数学函数 ---- */\n';
        defs += '#ifndef constrain\n';
        defs += '#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))\n';
        defs += '#endif\n';
        defs += '#ifndef map\n';
        defs += '#define map(x, in_min, in_max, out_min, out_max) \\\n';
        defs += '    (((x) - (in_min)) * ((out_max) - (out_min)) / (((in_max) - (in_min)) ? ((in_max) - (in_min)) : 1) + (out_min))\n';
        defs += '#endif\n';
        defs += 'static inline long mixly_random(long a, long b)\n';
        defs += '{\n';
        defs += '    long lo = (a < b) ? a : b;\n';
        defs += '    long hi = (a < b) ? b : a;\n';
        defs += '    return (hi <= lo) ? lo : lo + (long)(rand() % (hi - lo));\n';
        defs += '}\n';
        defs += '#ifndef random\n';
        defs += '#define random(a, b) mixly_random((long)(a), (long)(b))\n';
        defs += '#endif\n';
        defs += '\n';
        defs += 'static volatile uint32_t s_tick_ms = 0;\n';
        defs += '\n';
        /* printf -> USART3（ST-Link 虚拟串口）。
           GCC/newlib 用 _write（syscalls.c 里是 weak，这里给强定义覆盖）；
           Keil ARMCC 用 fputc，并需要在 Options for Target -> Target 勾 Use MicroLIB。
           不要再定义 _isatty —— 那个不是 weak，会重复定义。 */
        defs += '/* ---- printf 重定向到 USART3（GCC / Keil 双支持） ---- */\n';
        defs += '#if defined(__ARMCC_VERSION)\n';
        defs += '/* Keil：记得勾选 Options for Target -> Target -> Use MicroLIB */\n';
        defs += 'int fputc(int ch, FILE *f)\n';
        defs += '{\n';
        defs += '    (void)f;\n';
        defs += '    HAL_UART_Transmit(&huart3, (uint8_t *)&ch, 1, HAL_MAX_DELAY);\n';
        defs += '    return ch;\n';
        defs += '}\n';
        defs += '#else\n';
        defs += 'int _write(int fd, char *ptr, int len)\n';
        defs += '{\n';
        defs += '    (void)fd;\n';
        defs += '    HAL_UART_Transmit(&huart3, (uint8_t *)ptr, (uint16_t)len, HAL_MAX_DELAY);\n';
        defs += '    return len;\n';
        defs += '}\n';
        defs += '#endif\n';
        /* 状态机积木用了某个变量名但工程里没有对应的「声明」块时，自动补一句 */
        Object.keys(this.definitions_ || {}).forEach((k) => {
            if (k.indexOf('hal_sm_need_') !== 0) return;
            var nm = k.slice('hal_sm_need_'.length);
            if (!nm || this.definitions_['var_declare' + nm]) return;
            defs += 'volatile int ' + nm + ' = 0;   /* 状态机变量，自动补声明 */\n';
        });

        if (definitions.length) {
            defs += '\n' + definitions.join('\n') + '\n';
        }

        /* 用「松开才重新武装」的状态机做去抖：一次按下无论抖出几个上升沿，只认第一次。
           还需要主循环配合重新武装（loop 里插入），否则按第二次没反应。 */
        if (this.exti_isr_body_) {
            defs += '\nstatic volatile uint8_t s_btn_armed = 1;\n';
        }

        var loopCode = code;
        if (this.exti_isr_body_) {
            loopCode = '/* 松开按键后才重新允许下一次中断（主循环里做，响应快且不阻塞） */\n'
                + 'if (!s_btn_armed && HAL_GPIO_ReadPin(GPIOC, USER_Btn_Pin) == GPIO_PIN_RESET) {\n'
                + '    s_btn_armed = 1;\n'
                + '}\n'
                + code;
        }
        /* 用了「串口收到字符串」类积木时，每轮先轮询一次串口（非阻塞收字节攒成行） */
        if (this.needSerialLine_ || this.definitions_['hal_serial_line']) {
            loopCode = 'hal_serial_task();   /* 串口按行接收：非阻塞轮询 */\n' + loopCode;
        }

        var callbacks = '';
        callbacks += '/* ---- 固定回调（由积木填充，未使用时为空） ---- */\n';
        callbacks += 'void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim)\n{\n';
        callbacks += '    if (htim->Instance == TIM7) {\n';
        callbacks += '        s_tick_ms += 10;\n';
        if (this.timer_isr_body_) {
            callbacks += this.timer_isr_body_;
        }
        callbacks += '    }\n}\n';
        callbacks += '\n';
        callbacks += '/* USER 键中断（PC13 / EXTI）：gpio.c 里是 weak，这里覆盖 */\n';
        callbacks += 'void HAL_GPIO_EXTI_Callback(uint16_t GPIO_Pin)\n{\n';
        if (this.exti_isr_body_) {
            callbacks += '    static uint32_t s_last_btn_ms = 0;\n';
            callbacks += '    if (GPIO_Pin == USER_Btn_Pin) {\n';
            callbacks += '        uint32_t now_ms = HAL_GetTick();\n';
            callbacks += '        /* 一级去抖：还没松开过就不接受新中断（压制整段按下期间的抖动） */\n';
            callbacks += '        if (!s_btn_armed) {\n';
            callbacks += '            return;\n';
            callbacks += '        }\n';
            callbacks += '        /* 二级去抖：50 ms 时间窗，防止松开瞬间又抖出上升沿 */\n';
            callbacks += '        if (now_ms - s_last_btn_ms < 50U) {\n';
            callbacks += '            return;\n';
            callbacks += '        }\n';
            callbacks += '        s_last_btn_ms = now_ms;\n';
            callbacks += '        s_btn_armed = 0;\n';
            callbacks += this.exti_isr_body_;
            callbacks += '    }\n';
        } else {
            /* 没用「USER 键中断时执行」积木时不要引用 s_btn_armed，否则未声明 */
            callbacks += '    (void)GPIO_Pin;\n';
        }
        callbacks += '}\n';

        return {
            includes: includes,
            defs: defs,
            init: indent(setups.join('\n')),
            loop: indent(loopCode),
            callbacks: callbacks
        };
    }

    /* 整份 app.c */
    finish(code) {
        var p = this._parts(code);
        var out = '';
        out += '/* 由 Mixly 生成，请勿手改 —— 直接覆盖 Core/Src/app.c */\n';
        out += '#include "app.h"\n';
        out += '#include "main.h"\n';
        out += '#include "tim.h"\n';
        out += '#include "usart.h"\n';
        out += p.includes;
        out += '\n';
        out += p.defs;
        out += '\n';
        out += 'void app_init(void)\n{\n' + p.init + '}\n\n';
        out += 'void app_loop(void)\n{\n' + p.loop + '}\n\n';
        out += p.callbacks;
        return out;
    }

    /* 片段：写进 main.c 的 USER CODE 区 */
    sections(code) {
        return this._parts(code);
    }
}
