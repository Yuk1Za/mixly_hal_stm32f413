import * as Blockly from 'blockly/core';
import { Profile } from 'mixly';

import {
    ArduinoTextBlocks,
    ArduinoVariablesBlocks,
    ArduinoProceduresBlocks,
    ArduinoTextGenerators,
    ArduinoVariablesGenerators,
    ArduinoProceduresGenerators,
    Procedures,
    Variables
} from '@mixly/arduino';

import { HalGenerator } from './generator/hal_generator';

/* 硬件类：HAL 自己实现 */
import * as HalBlocks from './blocks/hal';
import * as HalGenerators from './generators/hal';

/* 纯逻辑类：从 arduino 板卡拷来，生成的都是标准 C 语句，
   只有 control 里 delay()/interrupts()/noInterrupts() 换成了 HAL 写法 */
import * as ControlBlocks from './blocks/control';
import * as ControlGenerators from './generators/control';
import * as LogicBlocks from './blocks/logic';
import * as LogicGenerators from './generators/logic';
import * as MathBlocks from './blocks/math';
import * as MathGenerators from './generators/math';
import * as ListsBlocks from './blocks/lists';
import * as ListsGenerators from './generators/lists';

import HalPins from './pins/pins';

import './css/color.css';

/*
 * 生成器实例
 *   注意：不能读 globalThis.Blockly.Arduino —— Mixly 核心从不创建它，
 *   它是由「当前选中的板卡包」自己赋值的。板卡加载时读全局会拿到 undefined，
 *   整个 bundle 在 forBlock 那行就抛错，后面所有积木注册都不执行（表现为积木箱全空）。
 */
const hal = new HalGenerator('HAL');

/* 不能写 Blockly.Arduino = —— 这里的 Blockly 是 ESM 命名空间对象，
   webpack 会把它编译成只读 setter，运行时抛 "Assignment to constant variable"。
   必须写真实全局对象。 */
globalThis.Blockly.Arduino = hal;
globalThis.Blockly.generator = hal;

Object.assign(Blockly.Variables, Variables);
Object.assign(Blockly.Procedures, Procedures);

Profile.default = {};
Object.assign(Profile, HalPins);
Object.assign(Profile.default, HalPins.hal_stm32f413);

/* 1) 注册积木外观 */
Object.assign(
    Blockly.Blocks,
    ArduinoTextBlocks,
    ArduinoVariablesBlocks,
    ArduinoProceduresBlocks,
    ControlBlocks,
    LogicBlocks,
    MathBlocks,
    ListsBlocks,
    HalBlocks
);

/* 2) 注册代码生成器（HAL 硬件块最后覆盖，权重最高） */
Object.assign(
    hal.forBlock,
    ArduinoTextGenerators,
    ArduinoVariablesGenerators,
    ArduinoProceduresGenerators,
    ControlGenerators,
    LogicGenerators,
    MathGenerators,
    ListsGenerators,
    HalGenerators
);
