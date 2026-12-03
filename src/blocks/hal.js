import * as Blockly from 'blockly/core';

const HUE = 210;

const LED_DROPDOWN = [
    ['LD1', '0'],
    ['LD2', '1'],
    ['LD3', '2']
];

const ONOFF_DROPDOWN = [
    ['亮', '1'],
    ['灭', '0']
];

export const hal_on_start = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('上电执行一次');
        this.appendStatementInput('DO');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('里面的积木只在初始化时跑一次（生成到 app_init / USER CODE 2），适合上电打印、赋初值');
    }
};

export const hal_led = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('灯')
            .appendField(new Blockly.FieldDropdown(LED_DROPDOWN), 'LED')
            .appendField('设为')
            .appendField(new Blockly.FieldDropdown(ONOFF_DROPDOWN), 'ON');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('用 PWM 满占空比点亮/熄灭（三个灯脚都配成了定时器复用）');
    }
};

export const hal_led_all = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('三灯全')
            .appendField(new Blockly.FieldDropdown(ONOFF_DROPDOWN), 'ON');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
    }
};

export const hal_delay_ms = {
    init: function () {
        this.setColour(HUE);
        this.appendValueInput('MS')
            .setCheck(Number)
            .appendField('延时');
        this.appendDummyInput("")
            .appendField('毫秒');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('HAL_Delay');
    }
};

export const hal_delay_us = {
    init: function () {
        this.setColour(HUE);
        this.appendValueInput('US')
            .setCheck(Number)
            .appendField('延时');
        this.appendDummyInput("")
            .appendField('微秒');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('用 DWT 周期计数器实现（HAL_Delay 只到毫秒）');
    }
};

export const hal_every_ms = {
    init: function () {
        this.setColour(HUE);
        this.appendValueInput('MS')
            .setCheck(Number)
            .appendField('每');
        this.appendDummyInput("")
            .appendField('毫秒');
        this.setInputsInline(true);
        this.setOutput(true, Boolean);
        this.setTooltip('非阻塞：到点返回一次「真」，其余时间返回「假」。不占用 CPU，也不会卡住按键和其它逻辑');
    }
};

export const hal_every_do = {
    init: function () {
        this.setColour(HUE);
        this.appendValueInput('MS')
            .setCheck(Number)
            .appendField('每');
        this.appendDummyInput("")
            .appendField('毫秒执行');
        this.setInputsInline(true);
        this.appendStatementInput('DO');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('非阻塞定时：到点才执行里面的积木，其余时间直接跳过。主循环不会被卡住');
    }
};

export const hal_sm = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('状态机')
            .appendField(new Blockly.FieldTextInput('state'), 'VAR');
        this.appendDummyInput("")
            .appendField('状态')
            .appendField(new Blockly.FieldNumber(0, -9999, 9999, 1), 'CUR')
            .appendField('持续')
            .appendField(new Blockly.FieldNumber(5000, 0, 600000, 1), 'MS')
            .appendField('毫秒 → 切到')
            .appendField(new Blockly.FieldNumber(1, -9999, 9999, 1), 'NEXT');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('变量名直接填英文（如 state），生成器会自动声明 volatile int state = 0；目前状态等于「状态」且持续时间够了就切到「切到」');
    }
};

export const hal_breath = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('灯')
            .appendField(new Blockly.FieldDropdown(LED_DROPDOWN), 'LED')
            .appendField('呼吸，一个来回');
        this.appendValueInput('PERIOD')
            .setCheck(Number);
        this.appendDummyInput("")
            .appendField('秒');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('非阻塞呼吸灯：占空比 0→1000→0 循环，不占用时间，主循环照常跑。离开这个模式时记得把灯灭掉');
    }
};

export const hal_button = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('USER 键被按下');
        this.setOutput(true, Boolean);
        this.setTooltip('读 PC13：按下为高电平');
    }
};

export const hal_button_isr = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('USER 键中断时执行');
        this.appendStatementInput('DO');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('PC13 上升沿触发（按下为高），生成 HAL_GPIO_EXTI_Callback；中断里不要放延时');
    }
};

export const hal_pwm = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('灯')
            .appendField(new Blockly.FieldDropdown(LED_DROPDOWN), 'LED')
            .appendField('占空比');
        this.appendValueInput('DUTY')
            .setCheck(Number);
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('占空比 0-1000（1000 = 常亮），用于呼吸灯');
    }
};

export const hal_print = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口打印')
            .appendField(new Blockly.FieldTextInput('hello'), 'TEXT');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('printf 到 USART3（ST-Link 虚拟串口，115200）');
    }
};

/* ---- 串口接收 ---- */

export const hal_serial_avail = {    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口可用字节数');
        this.setOutput(true, Number);
        this.setTooltip('非阻塞读一个字节：有数据返回 1，并把该字节存起来；没数据返回 0');
    }
};

export const hal_serial_cmd = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口收到字符')
            .appendField(new Blockly.FieldTextInput('1'), 'CH');
        this.setOutput(true, Boolean);
        this.setTooltip('判断最近一次收到的字节是不是这个字符（只取第一个字符）');
    }
};

export const hal_serial_bad = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口字符不在')
            .appendField(new Blockly.FieldTextInput('RG!'), 'TEXT')
            .appendField('里');
        this.setOutput(true, Boolean);
        this.setTooltip('白名单判断：收到的字符不在这几个字符里就为真。回车/换行不算非法。配合「串口可用字节数 > 0」使用');
    }
};

export const hal_serial_byte = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口最后的字节');
        this.setOutput(true, Number);
        this.setTooltip('最近一次收到的字节的 ASCII 值，没收到过是 -1');
    }
};

export const hal_serial_line_is = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口收到字符串')
            .appendField(new Blockly.FieldTextInput('LED1 on'), 'TEXT');
        this.setOutput(true, Boolean);
        this.setTooltip('按行比较：串口发 "LED1 on" 加回车换行；判据是整行完全相同（区分大小写）');
    }
};

export const hal_serial_newline = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口有新的一行');
        this.setOutput(true, Boolean);
        this.setTooltip('收到一整行时返回真，读一次就清除（适合做「有新命令才处理」）');
    }
};

export const hal_timer_start = {    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('定时器每');
        this.appendValueInput('MS')
            .setCheck(Number);
        this.appendDummyInput("")
            .appendField('毫秒中断一次');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('启动 TIM7 更新中断');
    }
};

export const hal_timer_isr = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('定时器中断时执行');
        this.appendStatementInput('DO');
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('生成到 HAL_TIM_PeriodElapsedCallback 里，运行在中断上下文');
    }
};

export const hal_tick_count = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('定时器中断次数');
        this.setOutput(true, Number);
        this.setTooltip('TIM7 每进一次中断 +1；用它确认中断有没有在跑，不需要声明变量');
    }
};

export const hal_print_num = {
    init: function () {
        this.setColour(HUE);
        this.appendValueInput('VALUE')
            .setCheck(null)
            .appendField('串口打印数值');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('printf("%ld")，走 ST-Link 虚拟串口 115200');
    }
};

export const hal_print_mix = {
    init: function () {
        this.setColour(HUE);
        this.appendDummyInput("")
            .appendField('串口打印')
            .appendField(new Blockly.FieldTextInput('LED'), 'TEXT');
        this.appendValueInput('VALUE')
            .setCheck(null)
            .appendField('数值');
        this.setInputsInline(true);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        this.setTooltip('文本 + 空格 + 数值，例如 LED 2；不需要数值时用「串口打印」');
    }
};
