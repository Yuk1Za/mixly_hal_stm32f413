/**
 * 硬件类积木的 HAL 生成器
 * 引脚/定时器分配与 D:\fz\stm32\temp 的 CubeMX 配置对应：
 *   LD1 PB0  → TIM3_CH3    LD2 PB7 → TIM4_CH2    LD3 PB14 → TIM12_CH1
 *   USER 键 PC13（按下为高）  串口 USART3  周期中断 TIM7（10 kHz 计数）
 */

const LED_MAP = [
    { macro: 'LD1_Pin', tim: 'htim3',  ch: 'TIM_CHANNEL_3' },
    { macro: 'LD2_Pin', tim: 'htim4',  ch: 'TIM_CHANNEL_2' },
    { macro: 'LD3_Pin', tim: 'htim12', ch: 'TIM_CHANNEL_1' },
];

const LED_PERIOD = 1000;   /* 等于 ARR+1 */

function ensurePwm(generator, idx) {
    var m = LED_MAP[idx];
    generator.setups_['hal_pwm' + idx] =
        'HAL_TIM_PWM_Start(&' + m.tim + ', ' + m.ch + ');';
}

function ledWrite(generator, idx, dutyExpr) {
    ensurePwm(generator, idx);
    var m = LED_MAP[idx];
    return '__HAL_TIM_SET_COMPARE(&' + m.tim + ', ' + m.ch + ', ' + dutyExpr + ');\n';
}

export const hal_led = function (_, generator) {
    var idx = parseInt(this.getFieldValue('LED'), 10) || 0;
    var on = this.getFieldValue('ON') === '1';
    return ledWrite(generator, idx, on ? String(LED_PERIOD) : '0');
};

export const hal_led_all = function (_, generator) {
    var on = this.getFieldValue('ON') === '1';
    var duty = on ? String(LED_PERIOD) : '0';
    var code = '';
    for (var i = 0; i < LED_MAP.length; i++) {
        code += ledWrite(generator, i, duty);
    }
    return code;
};

export const hal_delay_ms = function (_, generator) {
    var ms = generator.valueToCode(this, 'MS', generator.ORDER_ATOMIC) || '0';
    return 'HAL_Delay(' + ms + ');\n';
};

export const hal_delay_us = function (_, generator) {    var us = generator.valueToCode(this, 'US', generator.ORDER_ATOMIC) || '0';
    /* DWT 周期计数器：96 MHz 下 1 us = 96 个周期 */
    generator.definitions_['hal_dwt_helper'] =
        'static inline void hal_delay_us(uint32_t us)\n'
        + '{\n'
        + '    uint32_t start = DWT->CYCCNT;\n'
        + '    uint32_t ticks = us * (SystemCoreClock / 1000000U);\n'
        + '    while ((DWT->CYCCNT - start) < ticks) { }\n'
        + '}\n';
    generator.setups_['hal_dwt_init'] =
        'CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;\n'
        + 'DWT->CYCCNT = 0;\n'
        + 'DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;';
    return 'hal_delay_us(' + us + ');\n';
};

/* 呼吸灯：占空比 0 → 1000 → 0 往复。状态放在花括号内的 static 里，
   每个积木独立，非阻塞（只比较 HAL_GetTick）。一个来回 = 200 步。 */
export const hal_breath = function (_, generator) {
    var idx = parseInt(this.getFieldValue('LED'), 10) || 0;
    var period = generator.valueToCode(this, 'PERIOD', generator.ORDER_ATOMIC) || '2';
    var m = LED_MAP[idx];
    ensurePwm(generator, idx);
    return '/* 呼吸灯：一个来回 ' + period + ' 秒（非阻塞） */\n'
        + '{\n'
        + '    static uint32_t s_bt = 0;\n'
        + '    static int s_duty = 0;\n'
        + '    static int s_dir = 10;\n'
        + '    uint32_t s_now = HAL_GetTick();\n'
        + '    uint32_t s_step = (uint32_t)(((' + period + ') * 1000) / 200);\n'
        + '    if (s_step < 1U) {\n'
        + '        s_step = 1U;\n'
        + '    }\n'
        + '    if ((uint32_t)(s_now - s_bt) >= s_step) {\n'
        + '        s_bt = s_now;\n'
        + '        s_duty += s_dir;\n'
        + '        if (s_duty >= 1000) {\n'
        + '            s_duty = 1000;\n'
        + '            s_dir = -s_dir;\n'
        + '        }\n'
        + '        if (s_duty <= 0) {\n'
        + '            s_duty = 0;\n'
        + '            s_dir = -s_dir;\n'
        + '        }\n'
        + '        __HAL_TIM_SET_COMPARE(&' + m.tim + ', ' + m.ch + ', s_duty);\n'
        + '    }\n'
        + '}\n';
};

export const hal_button = function (_, generator) {
    return ['(HAL_GPIO_ReadPin(GPIOC, USER_Btn_Pin) == GPIO_PIN_SET)', generator.ORDER_EQUALITY];
};

export const hal_pwm = function (_, generator) {
    var idx = parseInt(this.getFieldValue('LED'), 10) || 0;
    var duty = generator.valueToCode(this, 'DUTY', generator.ORDER_ATOMIC) || '0';
    return ledWrite(generator, idx, duty);
};

export const hal_print = function (_, generator) {
    var text = String(this.getFieldValue('TEXT') || '');
    text = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return 'printf("' + text + '\\r\\n");\n';
};

export const hal_timer_start = function (_, generator) {
    var ms = generator.valueToCode(this, 'MS', generator.ORDER_ATOMIC) || '10';
    /* TIM7 现配 PSC=9599 → 10 kHz，所以 n 毫秒 = n*10 个计数 */
    generator.setups_['hal_tim7_psc'] = '__HAL_TIM_SET_PRESCALER(&htim7, 9600 - 1);';
    generator.setups_['hal_tim7_arr'] = '__HAL_TIM_SET_AUTORELOAD(&htim7, ' + ms + 'UL * 10UL - 1UL);';
    generator.setups_['hal_tim7_start'] = 'HAL_TIM_Base_Start_IT(&htim7);';
    return '';
};

export const hal_timer_isr = function (_, generator) {
    var body = generator.statementToCode(this, 'DO');
    if (typeof generator.setTimerIsr === 'function') {
        generator.setTimerIsr(body);
    }
    return '';
};

/* 中断计数：s_tick_ms 每次进 TIM7 中断 +10，除 10 就是中断次数 */
export const hal_tick_count = function (_, generator) {
    return ['(s_tick_ms / 10)', generator.ORDER_ATOMIC];
};

export const hal_print_num = function (_, generator) {
    var v = generator.valueToCode(this, 'VALUE', generator.ORDER_ATOMIC) || '0';
    return 'printf("%ld\\r\\n", (long)(' + v + '));\n';
};

/* 文本 + 数值，例如 LED 2 */
export const hal_print_mix = function (_, generator) {
    var text = String(this.getFieldValue('TEXT') || '');
    text = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    var v = generator.valueToCode(this, 'VALUE', generator.ORDER_ATOMIC) || '0';
    return 'printf("' + text + ' %ld\\r\\n", (long)(' + v + '));\n';
};

/* ---------------- 串口接收 ----------------
   非阻塞读一个字节，并把最后一次收到的字符缓存起来：
   「可用字节数」负责真正读，另外两块只比较缓存，
   这样同一轮循环里多个「收到字符 X」判断不会互相吃掉数据。 */
function ensureSerialRx(generator) {
    generator.definitions_['hal_serial_rx'] =
        '/* ---- 串口接收：非阻塞读一个字节，缓存最后一次收到的字符 ---- */\n'
        + 'static int s_serial_last = -1;\n'
        + 'static int hal_serial_available(void)\n'
        + '{\n'
        + '    uint8_t ch;\n'
        + '    if (HAL_UART_Receive(&huart3, &ch, 1, 0) == HAL_OK) {\n'
        + '        s_serial_last = (int)ch;\n'
        + '        return 1;\n'
        + '    }\n'
        + '    return 0;\n'
        + '}\n';
}

export const hal_serial_avail = function (_, generator) {
    ensureSerialRx(generator);
    return ['hal_serial_available()', generator.ORDER_ATOMIC];
};

export const hal_serial_cmd = function (_, generator) {
    ensureSerialRx(generator);
    var ch = String(this.getFieldValue('CH') || '1').charAt(0);
    ch = ch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return ["(s_serial_last == '" + ch + "')", generator.ORDER_EQUALITY];
};

/* 白名单：收到的字符不在给定字符串里为真（CR/LF 不算非法） */
export const hal_serial_bad = function (_, generator) {
    ensureSerialRx(generator);
    var t = cEscape(this.getFieldValue('TEXT') || '');
    return ['(s_serial_last >= 0 && s_serial_last != 13 && s_serial_last != 10'
        + ' && strchr("' + t + '", s_serial_last) == NULL)', generator.ORDER_ATOMIC];
};

export const hal_serial_byte = function (_, generator) {
    ensureSerialRx(generator);
    return ['s_serial_last', generator.ORDER_ATOMIC];
};

/* ---------------- 串口按行接收（字符串） ----------------
   每轮主循环调用 hal_serial_task() 把收到的字节攒成一行，
   判断块只比较行缓冲，和字符级积木是两套独立状态（别混用）。 */
function ensureSerialLine(generator) {
    generator.definitions_['hal_serial_line'] =
        '/* ---- 串口按行接收（非阻塞，每轮主循环轮询一次） ---- */\n'
        + 'static char    s_line[64] = { 0 };\n'
        + 'static uint8_t s_line_len = 0;\n'
        + 'static volatile uint8_t s_line_ready = 0;\n'
        + '\n'
        + 'static void hal_serial_task(void)\n'
        + '{\n'
        + '    uint8_t ch;\n'
        + '    while (HAL_UART_Receive(&huart3, &ch, 1, 0) == HAL_OK) {\n'
        + "        if (ch == '\\n' || ch == '\\r') {\n"
        + '            if (s_line_len > 0) {\n'
        + '                s_line[s_line_len] = 0;\n'
        + '                s_line_ready = 1;\n'
        + '                s_line_len = 0;\n'
        + '            }\n'
        + '        } else if (s_line_len < sizeof(s_line) - 1) {\n'
        + '            s_line[s_line_len++] = (char)ch;\n'
        + '        }\n'
        + '    }\n'
        + '}\n'
        + '\n'
        + 'static int hal_serial_line_is(const char *want)\n'
        + '{\n'
        + '    return (strcmp(s_line, want) == 0);\n'
        + '}\n'
        + '\n'
        + 'static int hal_serial_take_new(void)\n'
        + '{\n'
        + '    int r = s_line_ready;\n'
        + '    s_line_ready = 0;\n'
        + '    return r;\n'
        + '}\n';
    generator.needSerialLine_ = true;
}

function cEscape(text) {
    return String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/* 串口收到的整行是否等于给定字符串 */
export const hal_serial_line_is = function (_, generator) {
    ensureSerialLine(generator);
    var t = cEscape(this.getFieldValue('TEXT') || '');
    return ['(hal_serial_line_is("' + t + '"))', generator.ORDER_ATOMIC];
};

/* 是否收到了新的一行（读一次就清除） */
export const hal_serial_newline = function (_, generator) {
    ensureSerialLine(generator);
    return ['hal_serial_take_new()', generator.ORDER_ATOMIC];
};

/* USER 键 EXTI：中断体写进 HAL_GPIO_EXTI_Callback */
export const hal_button_isr = function (_, generator) {
    var body = generator.statementToCode(this, 'DO');
    if (typeof generator.setExtiIsr === 'function') {
        generator.setExtiIsr(body);
    }
    return '';
};

/* 非阻塞周期触发：每个积木一份独立计时状态，到点返回一次 1。
   配合「如果」使用，主循环继续跑，按键/串口都不受影响。 */
export const hal_every_ms = function (_, generator) {
    var ms = generator.valueToCode(this, 'MS', generator.ORDER_ATOMIC) || '500';
    /* 用积木 id 生成唯一函数名，避免多个积木共用一份状态 */
    var uid = ('b' + (this.id || 'x')).replace(/[^A-Za-z0-9_]/g, '_');
    var prev = uid + '_prev';
    var fn = uid + '_hit';

    generator.definitions_['hal_every_' + uid] =
        '/* 非阻塞周期触发（每 ' + ms + ' 毫秒一次） */\n'
        + 'static uint32_t ' + prev + ' = 0;\n'
        + 'static int ' + fn + '(void)\n'
        + '{\n'
        + '    uint32_t now = HAL_GetTick();\n'
        + '    if ((uint32_t)(now - ' + prev + ') >= (uint32_t)(' + ms + ')) {\n'
        + '        ' + prev + ' = now;\n'
        + '        return 1;\n'
        + '    }\n'
        + '    return 0;\n'
        + '}\n';

    return [fn + '()', generator.ORDER_ATOMIC];
};

/* 非阻塞定时（容器型）：到点才执行里面的积木。
   状态放在花括号内的 static 里 → 每个积木天然独立，不需要按 id 命名，
   也不用 return，所以 main.c 模式和 app.c 模式都能用。 */
export const hal_every_do = function (_, generator) {
    var ms = generator.valueToCode(this, 'MS', generator.ORDER_ATOMIC) || '500';
    var body = generator.statementToCode(this, 'DO');
    return '/* 每 ' + ms + ' ms 执行一次（非阻塞） */\n'
        + '{\n'
        + '    static uint32_t s_prev = 0;\n'
        + '    uint32_t now_ms = HAL_GetTick();\n'
        + '    if ((uint32_t)(now_ms - s_prev) >= (uint32_t)(' + ms + ')) {\n'
        + '        s_prev = now_ms;\n'
        + body
        + '    }\n'
        + '}\n';
};

/* 上电执行一次：内容并进 setups_，由生成器放到 app_init / USER CODE 2 */
export const hal_on_start = function (_, generator) {
    var body = generator.statementToCode(this, 'DO');
    if (body && body.trim()) {
        generator.setups_['setup_hal_on_start'] = body.replace(/\s+$/, '');
    }
    return '';
};

/* ---------------- 状态机 ----------------
   一个变量当状态，每个「状态机」积木声明一条转移规则。
   进入某状态时记起点，到点就切到下一状态并重置起点；
   全程只比较 HAL_GetTick()，不占用时间、不阻塞。 */
/* 把用户填的名字变成合法的 C 标识符：只留字母数字下划线，数字开头补 _ */
function toCIdent(text) {
    var s = String(text || '').trim().replace(/[^A-Za-z0-9_]/g, '_');
    if (!s) s = 'state';
    if (/^[0-9]/.test(s)) s = '_' + s;
    return s;
}

function ensureStateMachine(generator, key) {
    generator.definitions_['hal_sm_' + key] =
        '/* ---- 状态机（非阻塞，靠 HAL_GetTick 推进） ---- */\n'
        + 'static uint32_t hal_sm_' + key + '_t0 = 0;\n'
        + 'static int      hal_sm_' + key + '_started = 0;\n'
        + 'static void hal_sm_' + key
        + '(int cur, int want, uint32_t dur_ms, int next, volatile int *state)\n'
        + '{\n'
        + '    if (cur != want) {\n'
        + '        return;\n'
        + '    }\n'
        + '    if (!hal_sm_' + key + '_started) {\n'
        + '        hal_sm_' + key + '_t0 = HAL_GetTick();\n'
        + '        hal_sm_' + key + '_started = 1;\n'
        + '        return;\n'
        + '    }\n'
        + '    if ((uint32_t)(HAL_GetTick() - hal_sm_' + key + '_t0) >= dur_ms) {\n'
        + '        *state = next;\n'
        + '        hal_sm_' + key + '_t0 = HAL_GetTick();\n'
        + '    }\n'
        + '}\n';
}

export const hal_sm = function (_, generator) {
    var name = toCIdent(this.getFieldValue('VAR'));
    var cur = this.getFieldValue('CUR');
    var ms = this.getFieldValue('MS');
    var next = this.getFieldValue('NEXT');
    ensureStateMachine(generator, name);
    /* 记一笔：_parts() 里若发现没有「声明」块，就自动补 volatile int <name> = 0; */
    generator.definitions_['hal_sm_need_' + name] = '';
    return 'hal_sm_' + name + '(' + name + ', ' + cur + ', ' + ms + 'UL, ' + next + ', &' + name + ');\n';
};
