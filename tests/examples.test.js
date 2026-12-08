/**
 * The example programs in examples/ as a golden set.
 *
 * Every example's source is assembled, and its program run on the
 * simulator and checked for what its header says it does. Adding a
 * source to examples/ adds it to the checks below.
 *
 * Run with: npm test
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert';
import {createSim, flushTimers, bitsToNumber, highAddressLeds} from './fixture.js';
import {EXAMPLES_DIR, loadExamples, loadExample} from './examples.js';
import {Asm8080} from '../js/asm8080.js';
import {CPU8080 as cpu} from '../js/8080.js';
import {Sio} from '../js/sio.js';
import {Teletype} from '../js/teletype.js';
import fs from 'node:fs';
import path from 'node:path';

const EXAMPLES = loadExamples();

/** Creates a powered-on simulator holding the given example at its org. */
function simFor(example) {
    const fixture = createSim(example.memory);
    fixture.sim.powerOn();
    flushTimers();
    fixture.sim.initMem(false);
    fixture.sim.loadData(example.org, example.bytes);
    return fixture;
}

test('examples/ holds the programs, each with its header', () => {
    assert.ok(EXAMPLES.length >= 5,
              'expected the example programs, found ' + EXAMPLES.length);
    for (const example of EXAMPLES) {
        assert.ok(example.name, example.id + ' needs a name');
        assert.ok(example.desc, example.id + ' needs a description');
        assert.ok(example.bytes.length > 0, example.id + ' has no bytes');
    }
});

test('every line of every example fits the editor, at 80 characters', () => {
    for (const example of EXAMPLES) {
        for (const [i, line] of example.text.split('\n').entries()) {
            assert.ok([...line].length <= 80, example.id + ':' + (i + 1) + ' is too long');
        }
    }
});

test('examples/README.md lists every program and its bytes', () => {
    const readme = fs.readFileSync(
        path.join(EXAMPLES_DIR, 'README.md'), 'utf8');
    for (const example of EXAMPLES) {
        assert.ok(readme.includes(example.id + '.asm'),
                  'README.md does not link ' + example.id + '.asm');
        assert.ok(readme.includes(example.hex),
                  'README.md does not carry the bytes of ' + example.id +
                      '; it assembles to: ' + example.hex);
    }
});

/** The example ids js/panel-load.js offers, read out of the source. */
function offeredExamples() {
    const panel = fs.readFileSync(
        path.join(import.meta.dirname, '..', 'js', 'panel-load.js'), 'utf8');
    const block = panel.match(/panel\.EXAMPLES = \[([^\]]*)\]/);
    assert.ok(block, 'panel-load.js should declare panel.EXAMPLES');
    return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test('both menus offer every example, and only real ones', () => {
    // The Load menu and the Assembler's Examples menu are one list.
    const offered = offeredExamples();
    const onDisk = EXAMPLES.map((e) => e.id);
    assert.deepStrictEqual([...offered].sort(), [...onDisk].sort(),
                           'panel.EXAMPLES and examples/*.asm must match');
    assert.doesNotMatch(fs.readFileSync(
        path.join(import.meta.dirname, '..', 'js', 'asmtab.js'), 'utf8'),
                        /asmtab\.EXAMPLES = \[/,
                        'the Assembler keeps no list of its own');
});

test('every example fits its machine, and says where to watch', () => {
    // The smallest machine, unless a ';;; memory:' header asks for one
    // of the sizes the Memory menu offers, which loading it installs.
    for (const example of EXAMPLES) {
        assert.ok([256, 4096, 8192].includes(example.memory),
                  example.id + ': ;;; memory: must be 4096 or 8192');
        assert.ok(example.org + example.bytes.length <= example.memory,
                  example.id + ' does not fit the ' + example.memory +
                      ' byte machine');
        assert.ok(['panel', 'teletype'].includes(example.device),
                  example.id + ' needs a ";;; device: panel" or' +
                      ' ";;; device: teletype" header');
    }
});

test('the menus list the panel programs first, then the teletype ones', () => {
    // A teletype program watched on the front panel looks like a
    // machine that has died, so which device a program speaks through
    // is the first thing the order sorts by. See panel.EXAMPLES.
    const byId = {};
    for (const example of EXAMPLES) {
        byId[example.id] = example;
    }
    const devices = offeredExamples().map((id) => byId[id].device);
    const firstTeletype = devices.indexOf('teletype');
    assert.notStrictEqual(firstTeletype, -1, 'expected both groups');
    assert.ok(!devices.slice(firstTeletype).includes('panel'),
              'a panel program is listed after a teletype one: ' +
                  devices.join(', '));
});

for (const example of EXAMPLES) {
    test(example.id + ': does not depend on what RESET left behind', () => {
        // A real 8080's RESET line clears the program counter and
        // nothing else, so a program started after another one has run
        // begins with that program's registers still in place. None of
        // these examples should care. Two read a register they never
        // set: kill-the-bit, E through LDAX D, which reaches only the
        // low address lamps its display does not use; and guess-letter,
        // B, on purpose, as where its letter's randomness starts.
        for (const poison of [0x00, 0xff, 0xa5]) {
            const {sim} = simFor(example);
            for (const r of ['A', 'B', 'C', 'D', 'E', 'H', 'L']) {
                cpu.set(r, poison);
            }
            cpu.set('SP', 0xbeef);
            const limit = example.org + example.bytes.length;
            for (let i = 0; i < 10; i++) {
                sim.step(2000);
                const pc = cpu.status().pc;
                assert.ok(pc >= example.org && pc <= limit,
                          example.id + ' with registers ' +
                              poison.toString(16) + ': PC ran to ' +
                              pc.toString(16) + ', outside the program');
            }
        }
    });

    test(example.id + ': runs without leaving its own code', () => {
        const {sim} = simFor(example);
        const limit = example.org + example.bytes.length;
        for (let i = 0; i < 20; i++) {
            sim.step(2000);
            const pc = cpu.status().pc;
            assert.ok(pc >= example.org && pc <= limit,
                      example.id + ': PC ran to ' + pc.toString(16) +
                          ', outside the program at ' +
                          example.org.toString(16) + '-' + limit.toString(16));
        }
    });
}

/**
 * Creates a powered-on simulator holding the example, with an 88-SIO
 * and a sheet of teletype paper plugged in.
 */
function ttySimFor(id) {
    const fixture = simFor(loadExample(id));
    const tty = new Teletype();
    const sio = new Sio((byte) => tty.write(byte));
    sio.attachTo(fixture.sim);
    return {sim: fixture.sim, state: fixture.state, sio: sio, tty: tty};
}

test('tty-echo: prints back what is typed', () => {
    const {sim, sio, tty} = ttySimFor('tty-echo');
    sio.receiveText('PRINT 1');
    sim.step(2000);
    assert.strictEqual(tty.getText(), 'PRINT 1');

    // It keeps waiting, so later keys are echoed too.
    sio.receiveText('0');
    sim.step(500);
    assert.strictEqual(tty.getText(), 'PRINT 10');
});

test('tty-leds: echoes, and shows the ASCII code on the data lamps', () => {
    const {sim, state, sio, tty} = ttySimFor('tty-leds');
    sio.receiveText('A');
    sim.step(500);
    assert.strictEqual(tty.getText(), 'A');
    // 'A' is 41h: 01000001 on the data lamps.
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x41);

    sio.receiveText('B');
    sim.step(500);
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x42);
});

test('tty-hello: prints its message once and halts', () => {
    const {sim, tty} = ttySimFor('tty-hello');
    sim.step(4000);
    assert.strictEqual(tty.getText(), 'HELLO, WORLD!\n');
    // HLT, so running longer prints nothing more.
    sim.step(4000);
    assert.strictEqual(tty.getText(), 'HELLO, WORLD!\n');
});

test('tty-ascii: prints the printable set, wrapping at the margin', () => {
    const {sim, tty} = ttySimFor('tty-ascii');
    sim.step(20000);   // ~69 cycles per character, 95 of them
    // 20h to 7Eh is 95 characters on a 72 column carriage.
    assert.strictEqual(tty.getText().replace(/\n/g, '').length, 95);
    assert.ok(tty.getText().startsWith(' !"#$%&'));
    assert.ok(tty.getText().endsWith('}~'));
    assert.strictEqual(tty.lines.length, 2, 'the carriage wrapped once');
    assert.strictEqual(tty.lines[0].length, 72);
});

test('guess-letter: plays, and its hints are truthful', () => {
    // Played by binary search. If HIGHER or LOWER ever lied, the
    // search would run out of alphabet before finding the letter.
    const alphabet = (c) => c >= 0x41 && c <= 0x5a;
    for (const startDelay of [1, 40, 91, 150]) {
        const {sim, sio, tty} = ttySimFor('guess-letter');
        const settle = () => {
            let last = -1, idle = 0;
            for (let i = 0; i < 20000; i++) {
                sim.step(500);
                const n = tty.getText().length;
                if (n !== last) { last = n; idle = 0; } else if (++idle > 40) return;
            }
        };
        for (let i = 0; i < startDelay; i++) sim.step(500);
        sio.receive(0x20);           // any key starts it
        settle();
        assert.match(tty.getText(), /GUESS MY LETTER/);

        let lo = 0x41, hi = 0x5a, tries = 0, won = false;
        while (lo <= hi && tries < 8) {
            const guess = (lo + hi) >> 1;
            assert.ok(alphabet(guess), 'the search stayed inside A-Z');
            const before = tty.getText().length;
            sio.receive(guess);
            settle();
            const reply = tty.getText().slice(before);
            tries++;
            if (/GOT IT IN \d TRIES/.test(reply)) { won = true; break; }
            assert.match(reply, /HIGHER| LOWER/,
                         'every guess should get a hint: ' + reply);
            if (/HIGHER/.test(reply)) lo = guess + 1; else hi = guess - 1;
        }
        assert.ok(won, 'binary search should find the letter, delay ' + startDelay);
        assert.ok(tries <= 5, 'twenty-six letters need at most five guesses, took ' +
                  tries);
        assert.match(tty.getText(), new RegExp('GOT IT IN ' + tries + ' TRIES'),
                     'it should report the number of guesses it actually took');
    }
});

test('guess-letter: the letter is not always the same', () => {
    // The only randomness is how long the player takes to press a key,
    // so different start delays must give different letters.
    const letters = new Set();
    for (const startDelay of [1, 7, 23, 51, 88, 130, 177, 210]) {
        const {sim, sio, tty} = ttySimFor('guess-letter');
        const settle = () => {
            let last = -1, idle = 0;
            for (let i = 0; i < 20000; i++) {
                sim.step(500);
                const n = tty.getText().length;
                if (n !== last) { last = n; idle = 0; } else if (++idle > 40) return;
            }
        };
        for (let i = 0; i < startDelay; i++) sim.step(500);
        sio.receive(0x20);
        settle();
        let lo = 0x41, hi = 0x5a;
        for (let i = 0; i < 8 && lo <= hi; i++) {
            const guess = (lo + hi) >> 1;
            const before = tty.getText().length;
            sio.receive(guess);
            settle();
            const reply = tty.getText().slice(before);
            if (/GOT IT/.test(reply)) { letters.add(String.fromCharCode(guess)); break; }
            if (/HIGHER/.test(reply)) lo = guess + 1; else hi = guess - 1;
        }
    }
    assert.ok(letters.size >= 4,
              'expected a spread of letters, got ' + [...letters].sort().join(''));
});

test('adder: adds the two bytes it is given', () => {
    const {sim} = simFor(loadExample('adder'));
    sim.loadData(0x80, [1, 2]);
    sim.step(200);
    assert.strictEqual(sim.mem[0x82], 3);

    // It loops, so new operands are picked up on the next pass.
    sim.loadData(0x80, [0x10, 0x20]);
    sim.step(200);
    assert.strictEqual(sim.mem[0x82], 0x30);
});

test('pattern shift: 8Ch rotates right across the data lamps', () => {
    const {sim, state} = simFor(loadExample('pattern-shift'));
    sim.step(17);  // MVI A,8Ch (7) + OUT FFh (10).
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x8c);

    // Every later value is a rotation of the same pattern.
    const rotations = [0x8c, 0x46, 0x23, 0x91, 0xc8, 0x64, 0x32, 0x19];
    for (let i = 0; i < 8; i++) {
        sim.step(100);
        assert.ok(rotations.includes(bitsToNumber(state.dataLeds)),
                  'data LEDs must hold a rotation of 8Ch, got ' +
                      bitsToNumber(state.dataLeds));
    }
});

test('I/O echo: the data LEDs follow the sense switches', () => {
    const {sim, state} = simFor(loadExample('io-echo'));
    state.inputWord = 0xab12;  // The sense switches are A15-A8.
    sim.step(20);              // IN FFh (10) + OUT FFh (10).
    assert.strictEqual(bitsToNumber(state.dataLeds), 0xab);

    // One pass is IN (10) + OUT (10) + JMP (10), so give it a full loop
    // to pick the new value up.
    state.inputWord = 0x5a00;
    sim.step(60);
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x5a);
});

test('bouncing light: one dark bit walks the row and turns around', () => {
    const {sim, state} = simFor(loadExample('bouncing-light'));
    state.inputWord = 0;  // Switches down: the fastest setting.

    // The program writes the complement of a single set bit, so the
    // display is one dark LED on a lit row.
    const positions = [];
    for (let i = 0; i < 40; i++) {
        sim.step(4000);
        const shown = bitsToNumber(state.dataLeds);
        const dark = (~shown) & 0xff;
        assert.ok(dark !== 0 && (dark & (dark - 1)) === 0,
                  'exactly one LED must be dark, data LEDs held ' +
                      shown.toString(16));
        const position = Math.log2(dark);
        if (positions[positions.length - 1] !== position) {
            positions.push(position);
        }
    }

    // It moves one place at a time and only ever turns around at the
    // ends of the row, which is what makes it bounce instead of wrap.
    const seen = positions.join(',');
    let turns = 0;
    for (let i = 1; i < positions.length; i++) {
        const move = positions[i] - positions[i - 1];
        assert.ok(Math.abs(move) === 1,
                  'the bit moves one place at a time: ' + seen);
        if (i > 1 && move !== positions[i - 1] - positions[i - 2]) {
            turns++;
            assert.ok(positions[i - 1] === 0 || positions[i - 1] === 7,
                      'it may only turn around at D0 or D7: ' + seen);
        }
    }
    assert.ok(turns > 0, 'the bit should turn around: ' + seen);
});

test('bouncing light: raising the sense switches slows it down', () => {
    const stepsIn = function(inputWord) {
        const {sim, state} = simFor(loadExample('bouncing-light'));
        state.inputWord = inputWord;
        let moves = 0;
        let last = null;
        for (let i = 0; i < 30; i++) {
            sim.step(4000);
            const shown = bitsToNumber(state.dataLeds);
            if (last !== null && shown !== last) {
                moves++;
            }
            last = shown;
        }
        return moves;
    };
    assert.ok(stepsIn(0) > stepsIn(0xff00),
              'the bit should move less often with the switches raised');
});

test('kill the bit: the bit shows on the upper address LEDs (issue #1)', () => {
    const {sim, state} = simFor(loadExample('kill-the-bit'));
    // The game has no OUT; the display is the address bus side effect
    // of its LDAX D loop, which holds register D on A15-A8.
    sim.step(200);
    assert.strictEqual(highAddressLeds(state), 0x80);
});

test('kill the bit: the display works whatever E was left holding', () => {
    // The game sets D but never E, and reads memory at DE. Only the
    // upper address LEDs carry its display, so E is free to be
    // anything - which it now is, since RESET no longer clears it.
    for (const e of [0x00, 0x3c, 0xff]) {
        const {sim, state} = simFor(loadExample('kill-the-bit'));
        cpu.set('E', e);
        sim.step(200);
        assert.strictEqual(highAddressLeds(state), 0x80,
                           'with E = ' + e.toString(16));
    }
});

test('kill the bit: the lit bit rotates over time', () => {
    const {sim, state} = simFor(loadExample('kill-the-bit'));
    let rotated = false;
    for (let i = 0; i < 20 && !rotated; i++) {
        sim.step(50000);
        if (highAddressLeds(state) == 0x40) {
            rotated = true;
        }
    }
    assert.ok(rotated, 'the lit bit should rotate from A15 to A14');
});

test('kill the bit: the matching sense switch kills the bit', () => {
    const {sim, state} = simFor(loadExample('kill-the-bit'));
    sim.step(200);
    const litBit = highAddressLeds(state);
    assert.notStrictEqual(litBit, 0);

    // Raise the switch under the lit bit until XRA D clears the display.
    state.inputWord = litBit << 8;
    let killed = false;
    for (let i = 0; i < 300 && !killed; i++) {
        sim.step(2000);
        if (cpu.status().d == 0) {
            killed = true;
        }
    }
    assert.ok(killed, 'XRA D should zero the display register');

    // Lower it again and the row stays dark.
    state.inputWord = 0;
    sim.step(300000);
    assert.strictEqual(highAddressLeds(state), 0);
});

test('tty-subroutines: echoes through a subroutine each way', () => {
    const {sim, sio, tty} = ttySimFor('tty-subroutines');
    sio.receiveText('HI');
    sim.step(4000);
    assert.strictEqual(tty.getText(), 'HI');
    sio.receive(0x0d);
    sio.receiveText('THERE');
    sim.step(8000);
    assert.strictEqual(tty.getText(), 'HI\nTHERE', 'RETURN starts a new line');
});

test('multiply: the 16-bit product of two bytes', () => {
    for (const [x, y] of [[12, 13], [255, 255], [0, 99], [1, 200]]) {
        const {sim} = simFor(loadExample('multiply'));
        sim.mem[0x80] = x;
        sim.mem[0x81] = y;
        sim.step(4000);
        assert.strictEqual(sim.halted, true);
        assert.strictEqual(sim.mem[0x82] | (sim.mem[0x83] << 8), x * y,
                           x + ' x ' + y);
    }
});

test('print-number: three decimal digits', () => {
    for (const [value, printed] of [[156, '156'], [7, '007'], [255, '255'],
                                    [40, '040']]) {
        const {sim, tty} = ttySimFor('print-number');
        sim.mem[0x80] = value;
        sim.step(8000);
        assert.strictEqual(tty.getText(), printed + '\n');
        assert.strictEqual(sim.halted, true);
    }
});

test('macros: a lamp walks right, one place per delay', () => {
    const {sim, state} = simFor(loadExample('macros'));
    sim.step(300);
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x80, 'it starts left');
    // 3000H rounds of the delay, 25 cycles each, between the steps.
    sim.step(0x3000 * 26);
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x40);
    sim.step(0x3000 * 25);
    assert.strictEqual(bitsToNumber(state.dataLeds), 0x20);
    const result = Asm8080.assemble(loadExample('macros').text);
    assert.strictEqual(result.symbols.LOOP, undefined,
                       'LOOP is local to each expansion');
});

test('the README\'s assembly program makes exactly the bytes toggled in by hand', () => {
    // Write it in assembly says so of the program it shows, which is the adder.
    const readme = fs.readFileSync(
        path.join(import.meta.dirname, '..', 'README.md'), 'utf8');
    const section = readme.slice(readme.indexOf('### Write it in assembly'));
    assert.ok(section.length < readme.length, 'the section is there');
    const code = section.match(/```\n([\s\S]*?)```/)[1];
    const r = Asm8080.assemble(code);
    assert.deepStrictEqual(r.errors, []);
    const bytes = [];
    for (let a = r.start; a <= r.end; a++) bytes.push(r.memory.get(a));
    assert.deepStrictEqual(bytes, loadExample('adder').bytes);
    assert.strictEqual(loadExample('adder').hex,
                       '3a 80 00 47 3a 81 00 80 32 82 00 c3 00 00',
                       'the bytes Your first program, by hand, toggles in');
});

test('postfix-calc: works the sums in its header', () => {
    const {sim, sio, tty} = ttySimFor('postfix-calc');
    const settle = () => {
        let last = -1, idle = 0;
        for (let i = 0; i < 20000; i++) {
            sim.step(500);
            const n = tty.getText().length;
            if (n !== last) { last = n; idle = 0; } else if (++idle > 40) return;
        }
    };
    settle();
    assert.match(tty.getText(), /GHC Postfix Calculator/);
    for (const [sum, answer] of [['256 4 +', '260'], ['2 3 4 * +', '14'],
                                 ['2 3 4 + *', '14'], ['100 7 -', '93'],
                                 ['84 4 /', '21'], ['7 9 -', '65534'],
                                 // The three it got wrong as it came: a
                                 // zero test that took 511 for 0, twice,
                                 // and a - that went on to * (#31).
                                 ['5110 1 +', '5111'], ['3 1022 *', '3066'],
                                 ['60000 54613 -', '5387'],
                                 ['60000 53248 -', '6752'],
                                 // Too few for the operator, then numbers
                                 // left over: the next line starts afresh.
                                 ['+', '0'], ['1 2 3 +', '5'], ['9 4 -', '5'],
                                 ['100 0 /', '65535']]) {
        const before = tty.getText().length;
        sio.receiveText(sum + '\r');
        settle();
        const reply = tty.getText().slice(before);
        assert.match(reply, new RegExp('\\n' + answer + '\\n'),
                     sum + ' should print ' + answer + ', printed: ' + reply);
    }
});
