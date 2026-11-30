/**
 * HAL 板卡的引脚资料
 * 说明：HAL 模式下不使用"数字输出/输入"那类积木（引脚由 CubeMX 固定分配），
 * 这里保留一份最小表，供仍被继承的控制/数学积木中可能出现的 pins_* 引用兜底。
 */
const pins = {};

pins.hal_stm32f413 = {
    description: 'STM32F413ZH (HAL, CubeMX)',
    digital: [
        ['LD1', 'LD1'], ['LD2', 'LD2'], ['LD3', 'LD3'], ['B1', 'B1']
    ],
    analog: [],
    pwm: [['LD1', 'LD1'], ['LD2', 'LD2'], ['LD3', 'LD3']],
    interrupt: [['B1', 'B1']],
    SDA: [['PB9', 'PB9']],
    SCL: [['PB8', 'PB8']],
    MOSI: [['PA7', 'PA7']],
    MISO: [['PA6', 'PA6']],
    SCK: [['PA5', 'PA5']],
    serial_select: [['Serial', 'Serial']],
    serial: 115200
};

export default pins;
