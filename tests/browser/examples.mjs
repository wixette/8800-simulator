/**
 * One set of examples behind both menus: Load runs one and says where its
 * source is, the Assembler's Examples puts it in the editor (U5).
 */
export default async function(h) {
    const {js, viewport, fresh, press, verify, setSource, sleep, statusText} = h;
    const labels = (list) => js(`[...document.querySelectorAll('${list} li')].map(e => e.getAttribute('role') == 'presentation' ? '#' + e.textContent : e.dataset.value)`);
    await viewport(1280, 860); await fresh();
    // Load menu
    await press('#load-button'); await sleep(800);
    const load = await labels('#load-dropdown ul');
    const exampleIds = load.filter(v => v && v.startsWith('example:')).map(v => v.slice(8));
    verify('Load offers the 15 examples', exampleIds.length === 15, exampleIds.length);
    verify('Load still offers 4K BASIC', load.some(v => /basic/i.test(v || '')));
    // Choose Pattern shift from Load
    await press('#load-dropdown li[data-value="example:pattern-shift"]'); await sleep(400);
    const st = await statusText();
    verify('Load names where its source is', /Assembler › Examples/.test(st), st);
    verify('the Assembler editor is untouched by Load', (await js(`document.getElementById('asm-source').value`)) === '');
    await press('#s-sw-run'); await sleep(600);
    await press('#s-sw-stop'); await sleep(200);
    const pc = await js(`panel.linkCpu().pc`);
    verify('the loaded program runs (PC in its loop, past its start)', pc >= 2 && pc < 8, pc);
    // Assembler examples
    await press('#nav-asm'); await sleep(300);
    await press('#asm-examples-button'); await sleep(500);
    const asm = await labels('#asm-examples-list');
    const asmIds = asm.filter(v => v && !v.startsWith('#'));
    verify('Assembler offers the same 15, in the same order', JSON.stringify(asmIds) === JSON.stringify(exampleIds), JSON.stringify(asmIds));
    verify('Assembler offers no 4K BASIC', !asmIds.some(v => /basic/i.test(v)));
    await press('#asm-examples-list li[data-value="tty-subroutines"]'); await sleep(400);
    const src = await js(`document.getElementById('asm-source').value`);
    verify('Examples puts the source in the editor', src.startsWith(';;; name: Teletype echo, with subroutines'), src.slice(0, 40));
    verify('and says so', /Teletype echo, with subroutines/.test(await statusText()), await statusText());
    await press('#asm-assemble'); await sleep(400);
    const b = await js(`[0,1,2,3,4].map(i => panel.sim.mem[i])`);
    verify('Assemble loads its bytes (31 00 01 cd 16)', JSON.stringify(b) === '[49,0,1,205,22]', JSON.stringify(b));
    // Switching to another example asks first? No: unchanged example replaces freely.
    await press('#asm-examples-button'); await sleep(300);
    await press('#asm-examples-list li[data-value="guess-letter"]'); await sleep(400);
    verify('an unchanged example is replaced without asking',
           (await js(`document.getElementById('asm-source').value`)).includes('Guess my letter') &&
           !(await js(`document.getElementById('asm-replace-dialog').open`)));
    await setSource('  NOP  ; mine'); await sleep(200);
    await press('#asm-examples-button'); await sleep(300);
    await press('#asm-examples-list li[data-value="adder"]'); await sleep(400);
    verify('own text asks first', await js(`document.getElementById('asm-replace-dialog').open`));
    await press('#asm-replace-ok'); await sleep(300);
    verify('Replace puts in the adder', (await js(`document.getElementById('asm-source').value`)).includes('Add two numbers'));
    // Teletype example from Load
    await press('#load-button'); await sleep(300);
    await press('#load-dropdown li[data-value="example:tty-hello"]'); await sleep(300);
    const st2 = await statusText();
    verify('a teletype load names the source too', /Teletype\. Its source is in Assembler › Examples/.test(st2), st2);
    verify('Load leaves the editor alone', (await js(`document.getElementById('asm-source').value`)).includes('Add two numbers'));
    await press('#s-sw-run'); await sleep(800);
    await press('#nav-tty'); await sleep(300);
    const paper = await js(`document.getElementById('tty-paper').textContent`);
    verify('tty-hello prints its greeting', /HELLO, WORLD!/.test(paper), JSON.stringify(paper.replace(/\s+/g, " ").trim()));
    // An example that needs more memory than is installed gets it.
    verify('the machine is still 256 bytes', (await js(`panel.sim.mem.length`)) === 256);
    await press('#load-button'); await sleep(300);
    await press('#load-dropdown li[data-value="example:postfix-calc"]'); await sleep(300);
    verify('postfix-calc installs 4 KB first', (await js(`panel.sim.mem.length`)) === 4096);
    verify('and the Memory menu says so', /4 KB/.test(await js(`document.getElementById('memory-size').textContent`)),
           await js(`document.getElementById('memory-size').textContent`));
    await press('#s-sw-run'); await sleep(500);
    await js(`panel.sio.receiveText('256 4 +\\r')`); await sleep(1000);
    const calc = await js(`document.getElementById('tty-paper').textContent`);
    verify('postfix-calc works 256 4 +', /256 4 \+\s+260\s/.test(calc), JSON.stringify(calc.replace(/\s+/g, " ").trim()));
    // And the status line says the memory went in, not only that it was
    // switched on.
    await press('#memory-button'); await sleep(300);
    await press('#memory-dropdown li[data-value="256"]'); await sleep(300);
    await press('#load-button'); await sleep(300);
    await press('#load-dropdown li[data-value="example:postfix-calc"]'); await sleep(300);
    const st3 = await statusText();
    verify('Load says the 4 KB went in first', /^4 KB of memory was installed first/.test(st3) && !/switched on first/.test(st3), st3);
    // The Assembler's way in does the same (L15): back to 256 bytes,
    // and the listing still has no error, since it asks for 4 KB.
    await press('#memory-button'); await sleep(300);
    await press('#memory-dropdown li[data-value="256"]'); await sleep(300);
    verify('back to 256 bytes', (await js(`panel.sim.mem.length`)) === 256);
    await press('#nav-asm'); await sleep(300);
    await press('#asm-examples-button'); await sleep(300);
    await press('#asm-examples-list li[data-value="postfix-calc"]'); await sleep(400);
    verify('the calculator in the editor shows no error at 256 bytes', await js(`document.getElementById('asm-errors').hidden`));
    await press('#asm-assemble'); await sleep(400);
    verify('Assemble installs 4 KB first', (await js(`panel.sim.mem.length`)) === 4096);
    const st4 = await statusText();
    verify('and says so', /^4 KB of memory was installed first/.test(st4), st4);
    await press('#s-sw-run'); await sleep(500);
    await press('#nav-tty'); await sleep(300);
    await js(`panel.sio.receiveText('5110 1 +\\r')`); await sleep(1000);
    const calc2 = await js(`document.getElementById('tty-paper').textContent`);
    verify('postfix-calc works 5110 1 +', /5110 1 \+\s+5111\s/.test(calc2), JSON.stringify(calc2.replace(/\s+/g, " ").trim().slice(-80)));
    // The Assembler's errors follow the Memory menu, not only the next
    // edit: 1000H is past 4 KB and inside 8 KB.
    await press('#nav-asm'); await sleep(300);
    await setSource(' ORG 1000H\n HLT'); await sleep(800);
    verify('at 4 KB, 1000H is too big', !(await js(`document.getElementById('asm-errors').hidden`)));
    await press('#memory-button'); await sleep(300);
    await press('#memory-dropdown li[data-value="8192"]'); await sleep(300);
    verify('8 KB from the Memory menu clears the error', await js(`document.getElementById('asm-errors').hidden`));
    await press('#memory-button'); await sleep(300);
    await press('#memory-dropdown li[data-value="4096"]'); await sleep(300);
    verify('and 4 KB brings it back', !(await js(`document.getElementById('asm-errors').hidden`)));
    await viewport(390, 844); await press('#load-button'); await sleep(300);
    await press('#load-dropdown li[data-value="example:kill-the-bit"]'); await sleep(300);
    const ov = await js(`(() => { const e = document.getElementById('status-text'); return [e.scrollWidth, e.clientWidth, document.documentElement.scrollWidth]; })()`);
    verify('on a phone the longer status does not widen the page', ov[2] <= 390, JSON.stringify(ov));
    // The Assembler's toolbar: Examples, then Assemble, in the order
    // they are used, and nothing else beside them.
    for (const [width, height] of [[1280, 860], [390, 844]]) {
        await viewport(width, height); await press('#nav-asm'); await sleep(300);
        const bar = await js(`(() => {
            const e = document.querySelector('#asm-examples-button').getBoundingClientRect();
            const a = document.querySelector('#asm-assemble').getBoundingClientRect();
            const shown = [...document.querySelector('.asm-toolbar').children]
                .filter(c => c.offsetParent !== null && !c.classList.contains('toolbar-spacer')).map(c => c.id);
            return {order: e.right <= a.left && Math.abs(e.top - a.top) < 2, shown};
        })()`);
        verify(width + 'px: Examples, then Assemble, on one row', bar.order, JSON.stringify(bar));
        const expected = ['asm-examples-dropdown', 'asm-assemble'];
        verify(width + 'px: and no summary beside them', JSON.stringify(bar.shown) === JSON.stringify(expected), JSON.stringify(bar.shown));
    }
}

/**
 * An unchanged example is replaced without a question, after a reload
 * brought it back too; an edited one is asked about (U5).
 */
export async function replace(h) {
    const {js, viewport, fresh, press, verify, setSource, sleep} = h;
    const choose = async (id) => {
        await press('#asm-examples-button'); await sleep(500);
        await press(`#asm-examples-list li[data-value="${id}"]`); await sleep(300);
    };
    const asking = () => js(`document.getElementById('asm-replace-dialog').open`);
    const val = () => js(`document.getElementById('asm-source').value`);
    await viewport(1280, 860); await fresh();
    await press('#nav-asm'); await sleep(300);
    await choose('adder');
    verify('an example goes into an empty editor', (await val()).includes('Add two'));
    await js(`location.reload()`); await sleep(1500);
    await press('#nav-asm'); await sleep(300);
    verify('the reload brings it back', (await val()).includes('Add two'));
    await choose('macros');
    verify('and it is replaced without a question', !(await asking()) && (await val()).includes('Macros'));
    await setSource((await val()) + '\n NOP'); await sleep(200);
    await choose('adder');
    verify('an edited example is asked about', await asking());
    await press('#asm-replace-ok'); await sleep(300);
    verify('and replaced once the dialog says so', !(await asking()) && (await val()).includes('Add two'));
}
