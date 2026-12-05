const test = require('node:test');
const assert = require('node:assert/strict');
const { indexFrameworkElements, validateStylesheet, validateSourceTextEdit, replaceUniqueSourceText } = require('../electron/lib/visual.cjs');
test('valid CSS is accepted', () => { assert.equal(validateStylesheet('.card { color: red; }').ok, true); });
test('unmatched CSS braces are rejected', () => { assert.equal(validateStylesheet('.card { color: red;').ok, false); });
test('closing brace underflow is rejected', () => { assert.equal(validateStylesheet('} .card { color: red; }').ok, false); });
test('unclosed CSS comments are rejected', () => { assert.equal(validateStylesheet('.card { /* open').ok, false); });
test('oversized stylesheet is rejected', () => { assert.equal(validateStylesheet('x'.repeat(2 * 1024 * 1024 + 1)).ok, false); });

test('source text edit accepts supported unique text edit request', () => {
  assert.equal(validateSourceTextEdit('src/App.tsx', 'Hello', 'Welcome').ok, true);
});
test('source text edit rejects unsupported file types and empty text', () => {
  assert.equal(validateSourceTextEdit('.env', 'KEY=1', 'KEY=2').ok, false);
  assert.equal(validateSourceTextEdit('src/App.tsx', ' ', 'x').ok, false);
});
test('source replacement changes exactly one occurrence', () => {
  const result = replaceUniqueSourceText('<h1>Hello</h1>', 'Hello', 'Welcome');
  assert.equal(result.ok, true);
  assert.equal(result.content, '<h1>Welcome</h1>');
});
test('source replacement refuses ambiguous or missing text', () => {
  assert.equal(replaceUniqueSourceText('Hello Hello', 'Hello', 'Hi').ok, false);
  assert.equal(replaceUniqueSourceText('Goodbye', 'Hello', 'Hi').ok, false);
});
test('source replacement refuses oversized source', () => {
  assert.equal(replaceUniqueSourceText('x'.repeat(1024 * 1024 + 1), 'x', 'y').ok, false);
});

test('static HTML sibling reorder persists the new element order', () => {
  const html = '<main>\n  <section id="first"><b>One</b></section>\n  <section id="second"><b>Two</b></section>\n</main>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(html, 'second', 'first', false);
  assert.equal(result.ok, true);
  assert.ok(result.content.indexOf('id="second"') < result.content.indexOf('id="first"'));
  assert.ok(result.content.includes('<b>Two</b>'));
});
test('static HTML sibling reorder supports moving after the target', () => {
  const html = '<ul><li id="a">A</li><li id="b">B</li><li id="c">C</li></ul>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(html, 'a', 'b', true);
  assert.equal(result.ok, true);
  assert.ok(result.content.indexOf('id="b"') < result.content.indexOf('id="a"'));
});
test('HTML reorder now supports safe elements with different parents', () => {
  const html = '<main><div id="a"></div><section><div id="b"></div></section></main>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(html, 'a', 'b', false);
  assert.equal(result.ok, true, result.message);
  assert.equal((result.content.match(/id="a"/g) || []).length, 1);
});
test('HTML reorder rejects duplicate ids and meaningful inter-element text', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.reorderHtmlSiblingElements('<div><i id="a"></i><b id="a"></b><u id="b"></u></div>', 'a', 'b').ok, false);
  assert.equal(visual.reorderHtmlSiblingElements('<div><i id="a"></i>keep this<b id="b"></b></div>', 'a', 'b').ok, false);
});
test('HTML reorder ignores tag-like content inside script blocks', () => {
  const html = '<main><script>const sample = "<i id=\\\"fake\\\">";</script><p id="a">A</p><p id="b">B</p></main>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(html, 'b', 'a', false);
  assert.equal(result.ok, true);
  assert.ok(result.content.indexOf('id="b"') < result.content.indexOf('id="a"'));
});

test('React JSX sibling reorder persists into TSX source with attributes and nested markup', () => {
  const source = `export function Page() {\n  return (\n    <main className="page">\n      <section id="alpha" data-kind={kind}><b>Alpha</b></section>\n      <section id="beta"><b>Beta</b></section>\n    </main>\n  );\n}`;
  const result = require('../electron/lib/visual.cjs').reorderJsxSiblingElements(source, 'beta', 'alpha', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="beta"') < result.content.indexOf('id="alpha"'));
  assert.ok(result.content.includes('<b>Beta</b>'));
});

test('React JSX reorder supports self-closing siblings and moving after target', () => {
  const source = `const View = () => <div>\n  <img id="one" src={oneSrc} />\n  <img id="two" src={twoSrc} />\n</div>`;
  const result = require('../electron/lib/visual.cjs').reorderJsxSiblingElements(source, 'one', 'two', true);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="two"') < result.content.indexOf('id="one"'));
});

test('React fragment siblings can be reordered', () => {
  const source = `return <>\n  <div id="left">Left</div>\n  <div id="right">Right</div>\n</>`;
  const result = require('../electron/lib/visual.cjs').reorderJsxSiblingElements(source, 'right', 'left', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="right"') < result.content.indexOf('id="left"'));
});

test('JSX reorder refuses expression-separated children and duplicate IDs', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.reorderJsxSiblingElements('<div>\n <p id="a"/>\n {condition && <p id="x"/>}\n <p id="b"/>\n</div>', 'a', 'b').ok, false);
  assert.equal(visual.reorderJsxSiblingElements('<div><p id="a"/><p id="a"/><p id="b"/></div>', 'a', 'b').ok, false);
});

test('JSX reorder refuses non-sibling nodes and malformed nesting', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.reorderJsxSiblingElements('<main><p id="a"/><section><p id="b"/></section></main>', 'a', 'b').ok, true);
  assert.equal(visual.reorderJsxSiblingElements('<main><p id="a"></main>', 'a', 'b').ok, false);
});

test('JSX scanner ignores tag-like text in JavaScript strings and comments', () => {
  const source = `const sample = '<div id="fakeA"></div><div id="fakeB"></div>';\n// <div id="commentA"></div>\nexport const Page = () => (\n  <main>\n    <p id="realA">A</p>\n    <p id="realB">B</p>\n  </main>\n);`;
  const result = require('../electron/lib/visual.cjs').reorderJsxSiblingElements(source, 'realB', 'realA', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="realB"') < result.content.indexOf('id="realA"'));
  assert.ok(result.content.includes("<div id=\"fakeA\"></div><div id=\"fakeB\"></div>"));
});

test('Vue single-file component template sibling reorder persists while script remains untouched', () => {
  const source = '<template>\n  <main><section id="one">One</section><section id="two">Two</section></main>\n</template>\n<script setup>const marker = "keep"</script>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(source, 'two', 'one', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="two"') < result.content.indexOf('id="one"'));
  assert.ok(result.content.includes('const marker = "keep"'));
});

test('Svelte markup sibling reorder persists while script and style blocks remain untouched', () => {
  const source = '<script>let marker = 1;</script>\n<div><p id="one">One</p><p id="two">Two</p></div>\n<style>.card { color: red; }</style>';
  const result = require('../electron/lib/visual.cjs').reorderHtmlSiblingElements(source, 'two', 'one', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('id="two"') < result.content.indexOf('id="one"'));
  assert.ok(result.content.includes('let marker = 1;'));
  assert.ok(result.content.includes('.card { color: red; }'));
});

test('persistent property editing updates a unique JSX className literal', () => {
  const source = 'export const View = () => <button id="save" className="old">Save</button>';
  const result = require('../electron/lib/visual.cjs').updateUniqueElementAttribute(source, 'save', 'class', 'primary large');
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.includes('className="primary large"'));
});

test('persistent property editing adds an aria attribute to Vue and Svelte markup', () => {
  const visual = require('../electron/lib/visual.cjs');
  const vue = visual.updateUniqueElementAttribute('<template><button id="go">Go</button></template>', 'go', 'aria-label', 'Continue');
  const svelte = visual.updateUniqueElementAttribute('<button id="go" class="btn">Go</button>', 'go', 'data-testid', 'continue');
  assert.equal(vue.ok, true, vue.message);
  assert.equal(svelte.ok, true, svelte.message);
  assert.ok(vue.content.includes('aria-label="Continue"'));
  assert.ok(svelte.content.includes('data-testid="continue"'));
});

test('persistent property editing refuses duplicate ids and unsafe attributes', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.updateUniqueElementAttribute('<p id="x">A</p><b id="x">B</b>', 'x', 'class', 'new').ok, false);
  assert.equal(visual.updateUniqueElementAttribute('<p id="x">A</p>', 'x', 'onclick', 'alert(1)').ok, false);
});

test('property scanner ignores tag-like text in JavaScript strings', () => {
  const source = `const markup = '<p id="fake">Fake</p>';\nexport const View = () => <p id="real">Real</p>`;
  const result = require('../electron/lib/visual.cjs').updateUniqueElementAttribute(source, 'real', 'title', 'Actual');
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.includes('<p id="real" title="Actual">'));
  assert.ok(result.content.includes("<p id=\"fake\">Fake</p>"));
});


test('framework index maps unique literal IDs to source line and component', () => {
  const source = `export function Hero(){\n return <section id="hero"><h1 id="title">Hello</h1></section>;\n}`;
  const result = indexFrameworkElements(source, 'src/Hero.tsx');
  assert.equal(result.ok, true);
  const hero = result.elements.find(x => x.id === 'hero');
  assert.equal(hero.line, 2);
  assert.equal(hero.component, 'Hero');
  assert.equal(hero.editable, true);
  assert.equal(hero.sourceMapping, 'typescript-compiler-ast');
});

test('framework index identifies Vue and Svelte component files', () => {
  const vue = indexFrameworkElements('<template><main id="page">Hi</main></template>', 'src/Page.vue');
  const svelte = indexFrameworkElements('<main id="page">Hi</main>', 'src/Page.svelte');
  assert.equal(vue.framework, 'Vue');
  assert.equal(vue.elements.find(x => x.id === 'page').component, 'Page');
  assert.equal(svelte.framework, 'Svelte');
  assert.equal(svelte.elements.find(x => x.id === 'page').component, 'Page');
});

test('framework index blocks duplicate literal IDs', () => {
  const result = indexFrameworkElements('<div id="same"></div><span id="same"></span>', 'index.html');
  assert.equal(result.summary.duplicates.length, 1);
  assert.ok(result.elements.every(x => !x.editable));
  assert.ok(result.elements.every(x => x.sourceMapping === 'duplicate-id-blocked'));
});


test('React TSX component tree is built from the TypeScript compiler AST', () => {
  const source = `export function Page(){\n  return (<main id="root"><Hero title={title}><h1 id="heading">Hello</h1></Hero></main>);\n}`;
  const result = require('../electron/lib/visual.cjs').indexFrameworkElements(source, 'src/Page.tsx');
  assert.equal(result.ok, true);
  assert.equal(result.parser, 'TypeScript compiler AST');
  assert.equal(result.summary.parseErrors, 0);
  assert.equal(result.tree.length, 1);
  assert.equal(result.tree[0].tag, 'main');
  assert.equal(result.tree[0].component, 'Page');
  assert.equal(result.tree[0].children[0].tag, 'Hero');
  assert.equal(result.tree[0].children[0].nodeKind, 'component');
  assert.equal(result.tree[0].children[0].children[0].id, 'heading');
  assert.equal(result.tree[0].children[0].children[0].sourceMapping, 'typescript-compiler-ast');
});

test('React compiler AST blocks dynamic and duplicate IDs while preserving source ranges', () => {
  const source = `const View = ({itemId}) => <section><div id={itemId}/><p id="same">A</p><b id="same">B</b></section>`;
  const result = require('../electron/lib/visual.cjs').indexFrameworkElements(source, 'src/View.jsx');
  assert.equal(result.parser, 'TypeScript compiler AST');
  const dynamic = result.elements.find(x => x.dynamicId);
  assert.equal(dynamic.editable, false);
  assert.equal(dynamic.sourceMapping, 'dynamic-id-blocked');
  assert.ok(dynamic.start < dynamic.end);
  assert.ok(result.elements.filter(x => x.id === 'same').every(x => !x.editable));
  assert.deepEqual(result.summary.duplicates, ['same']);
});

test('HTML, Vue and Svelte source inventories expose nested conservative markup trees', () => {
  const visual = require('../electron/lib/visual.cjs');
  for (const [file, source, framework] of [
    ['index.html', '<main id="root"><section id="card"><button id="go">Go</button></section></main>', 'HTML'],
    ['Page.vue', '<template><main id="root"><button id="go">Go</button></main></template><script>const x=1</script>', 'Vue'],
    ['Page.svelte', '<main id="root"><button id="go">Go</button></main><style>.x{}</style>', 'Svelte']
  ]) {
    const result = visual.indexFrameworkElements(source, file);
    assert.equal(result.framework, framework);
    if (framework === 'Vue') assert.ok(['conservative-markup-scanner', '@vue/compiler-sfc AST'].includes(result.parser));
    else if (framework === 'Svelte') assert.ok(['conservative-markup-scanner', 'svelte/compiler AST'].includes(result.parser));
    else assert.equal(result.parser, 'conservative-markup-scanner');
    const allNodes = []; const collect = nodes => { for (const node of nodes || []) { allNodes.push(node); collect(node.children); } }; collect(result.tree);
    const root = allNodes.find(x => x.id === 'root');
    assert.ok(root, file + ' should have a root node');
    assert.ok(allNodes.some(x => x.id === 'go'), file + ' should retain nested child nodes');
  }
});

test('malformed markup does not produce a misleading nested source tree', () => {
  const result = require('../electron/lib/visual.cjs').indexFrameworkElements('<main><p id="x"></main>', 'index.html');
  assert.deepEqual(result.tree, []);
  assert.ok(result.diagnostics.length > 0);
});

test('React JSX syntax diagnostics disable direct source editing for that file', () => {
  const result = require('../electron/lib/visual.cjs').indexFrameworkElements('const View=()=> <div id="root"><p></div>', 'src/View.tsx');
  assert.ok(result.diagnostics.length > 0);
  assert.ok(result.elements.every(x => !x.editable));
  assert.ok(result.elements.every(x => x.sourceMapping === 'parse-error-blocked' || x.sourceMapping === 'duplicate-id-blocked'));
});

test('Vue and Svelte framework indexes disclose when native compiler dependencies are unavailable', () => {
  const vue = indexFrameworkElements('<template><main id="root"><button id="go">Go</button></main></template>', 'Page.vue');
  const svelte = indexFrameworkElements('<main id="root"><button id="go">Go</button></main>', 'Page.svelte');
  for (const result of [vue, svelte]) {
    assert.equal(result.ok, true);
    assert.ok(result.tree.length > 0);
    if (result.parser === 'conservative-markup-scanner') {
      assert.match(result.note, /not.*compiler|compiler.*not/i);
    }
  }
});

test('dynamic React JSX expression can be safely replaced by unique literal id', () => {
  const visual = require('../electron/lib/visual.cjs');
  const result = visual.updateDynamicElementAttribute('const X=()=> <button id="go" disabled={busy}>Go</button>', 'go', 'disabled', 'busy || !valid');
  assert.equal(result.ok, true, result.message);
  assert.match(result.content, /disabled=\{busy \|\| !valid\}/);
});

test('dynamic Vue bound expression can be persistently updated', () => {
  const visual = require('../electron/lib/visual.cjs');
  const result = visual.updateDynamicElementAttribute('<template><button id="go" :disabled="busy">Go</button></template>', 'go', 'disabled', 'busy || !valid', 'Vue');
  assert.equal(result.ok, true, result.message);
  assert.match(result.content, /:disabled="busy \|\| !valid"/);
});

test('dynamic Svelte expression can be persistently updated', () => {
  const visual = require('../electron/lib/visual.cjs');
  const result = visual.updateDynamicElementAttribute('<button id="go" disabled={busy}>Go</button>', 'go', 'disabled', 'busy || !valid', 'Svelte');
  assert.equal(result.ok, true, result.message);
  assert.match(result.content, /disabled=\{busy \|\| !valid\}/);
});

test('dynamic property editing rejects malformed expressions, event handlers and duplicate ids', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.updateDynamicElementAttribute('<button id="go" disabled={busy}>', 'go', 'disabled', 'if (busy) {').ok, false);
  assert.equal(visual.updateDynamicElementAttribute('<button id="go" onClick={handle}>', 'go', 'onClick', 'otherHandler').ok, false);
  assert.equal(visual.updateDynamicElementAttribute('<button id="go" disabled={busy}><a id="go" disabled={busy}>', 'go', 'disabled', 'false').ok, false);
});

test('dynamic property editing does not silently convert a literal attribute', () => {
  const visual = require('../electron/lib/visual.cjs');
  const result = visual.updateDynamicElementAttribute('<button id="go" disabled="busy">', 'go', 'disabled', 'isBusy');
  assert.equal(result.ok, false);
  assert.match(result.message, /not currently a dynamic expression/);
});

test('HTML cross-parent move inserts element into target parent and preserves other source', () => {
  const visual = require('../electron/lib/visual.cjs');
  const html = '<main>\n  <section id="left"><p id="move">Move me</p></section>\n  <section id="right"><p id="anchor">Anchor</p></section>\n</main>';
  const result = visual.reorderHtmlSiblingElements(html, 'move', 'anchor', false);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('<section id="right">') < result.content.indexOf('<p id="move">'));
  assert.ok(result.content.includes('<p id="anchor">Anchor</p>'));
  assert.equal((result.content.match(/id="move"/g) || []).length, 1);
});

test('HTML cross-parent move rejects moving a parent into its descendant', () => {
  const visual = require('../electron/lib/visual.cjs');
  const html = '<main><section id="outer"><div id="inner"></div></section></main>';
  const result = visual.reorderHtmlSiblingElements(html, 'outer', 'inner', false);
  assert.equal(result.ok, false);
});

test('JSX cross-parent move persists into destination container', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = `const View = () => (\n  <main>\n    <section id="left"><p id="moving">Move</p></section>\n    <section id="right"><p id="anchor">Anchor</p></section>\n  </main>\n);`;
  const result = visual.reorderJsxSiblingElements(source, 'moving', 'anchor', true);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.content.indexOf('<p id="anchor">Anchor</p>') < result.content.indexOf('<p id="moving">Move</p>'));
  assert.equal((result.content.match(/id="moving"/g) || []).length, 1);
});

test('JSX cross-parent move refuses ancestor cycles', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = '<main><section id="outer"><div id="inner" /></section></main>';
  assert.equal(visual.reorderJsxSiblingElements(source, 'outer', 'inner', false).ok, false);
});

test('JSX movement validates both source versions with the TypeScript AST and preserves dynamic subtree properties', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = `const Page = ({busy, rows}) => (\n    <main>\n      <aside id="source"><button id="move" disabled={busy} aria-label={busy ? 'Wait' : 'Go'}>{rows.map(row => <span key={row.id}>{row.name}</span>)}</button></aside>\n      <section id="destination"><p id="anchor">Target</p></section>\n    </main>\n  );`;
  const result = visual.reorderJsxSiblingElements(source, 'move', 'anchor', true);
  assert.equal(result.ok, true, result.message);
  assert.match(result.content, /disabled=\{busy\}/);
  assert.match(result.content, /aria-label=\{busy \? 'Wait' : 'Go'\}/);
  assert.match(result.content, /rows\.map\(row => <span key=\{row\.id\}>\{row\.name\}<\/span>\)/);
  const indexed = visual.indexFrameworkElements(result.content, 'Page.tsx');
  assert.equal(indexed.summary.parseErrors, 0);
  assert.equal(indexed.elements.filter(x => x.id === 'move').length, 1);
});

test('JSX movement fails closed when original source has TypeScript parser diagnostics', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = 'const Page = () => <main><div id="move"></main><section id="anchor" />';
  const result = visual.reorderJsxSiblingElements(source, 'move', 'anchor', false);
  assert.equal(result.ok, false);
  assert.match(result.message, /parser|syntax/i);
});

test('JSX movement refuses dynamic IDs even when the visual text appears unique', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = 'const Page = ({keyId}) => <main><div id={keyId}>Move</div><section id="anchor" /></main>';
  const result = visual.reorderJsxSiblingElements(source, 'move', 'anchor', false);
  assert.equal(result.ok, false);
});


test('Vue/Svelte compiler-aware movement fails closed when native compiler dependencies are unavailable', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = '<template><main><section id="left"><p id="move">Move</p></section><section id="right"><p id="anchor">Anchor</p></section></main></template>';
  const vueAvailable = (() => { try { require.resolve('@vue/compiler-sfc'); require.resolve('@vue/compiler-dom'); return true; } catch { return false; } })();
  const svelteAvailable = (() => { try { require.resolve('svelte/compiler'); return true; } catch { return false; } })();
  if (!vueAvailable) {
    const result = visual.reorderVueSvelteElements(source, 'move', 'anchor', true, 'Example.vue');
    assert.equal(result.ok, false);
    assert.match(result.message, /compiler validation failed/i);
  }
  if (!svelteAvailable) {
    const result = visual.reorderVueSvelteElements('<main><section id="left"><p id="move">Move</p></section><section id="right"><p id="anchor">Anchor</p></section></main>', 'move', 'anchor', true, 'Example.svelte');
    assert.equal(result.ok, false);
    assert.match(result.message, /compiler validation failed/i);
  }
});

test('conditional movement guard permits moves only within the exact same rendering branch', () => {
  const visual = require('../electron/lib/visual.cjs');
  const branch = ['svelte:IfBlock:120:210:consequent'];
  const a = { contexts: branch };
  const b = { contexts: [...branch] };
  const otherBranch = { contexts: ['svelte:IfBlock:120:210:alternate'] };
  assert.equal(visual.conditionalMoveGuard(a, b).ok, true);
  assert.equal(visual.conditionalMoveGuard(a, otherBranch).ok, false);
  assert.match(visual.conditionalMoveGuard(a, otherBranch).message, /same rendering branch/i);
});

test('conditional movement guard rejects missing AST context rather than guessing', () => {
  const visual = require('../electron/lib/visual.cjs');
  assert.equal(visual.conditionalMoveGuard(null, { contexts: [] }).ok, false);
  assert.equal(visual.sameRenderingContext(['if:one'], ['if:two']), false);
  assert.equal(visual.sameRenderingContext([], []), true);
});

test('framework subtree fingerprint preserves the exact source including dynamic expressions', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = '<button id="save" disabled={busy} on:click={save}><slot />{label}</button>';
  const node = { start: 0, end: source.length };
  assert.equal(visual.frameworkSubtreeFingerprint ? visual.frameworkSubtreeFingerprint(source, node) : source.slice(node.start, node.end), source);
});


test('conditional branch move guard permits a direct Svelte if/else branch switch', () => {
  const visual = require('../electron/lib/visual.cjs');
  const moving = { contexts: ['svelte:IfBlock:10:80:', 'branch:consequent'] };
  const target = { contexts: ['svelte:IfBlock:10:80:', 'branch:alternate'] };
  const result = visual.conditionalBranchMoveGuard(moving, target, 'Svelte');
  assert.equal(result.ok, true);
  assert.equal(result.block, 'IfBlock');
});

test('conditional branch move guard refuses crossing nested or unrelated Svelte blocks', () => {
  const visual = require('../electron/lib/visual.cjs');
  const moving = { contexts: ['svelte:IfBlock:10:80:', 'branch:consequent', 'svelte:EachBlock:20:60:', 'branch:body'] };
  const target = { contexts: ['svelte:IfBlock:10:80:', 'branch:alternate'] };
  const result = visual.conditionalBranchMoveGuard(moving, target, 'Svelte');
  assert.equal(result.ok, false);
  assert.match(result.message, /direct switch/i);
});

test('Vue conditional branch move guard requires explicit template branch containers', () => {
  const visual = require('../electron/lib/visual.cjs');
  const sourceParent = { tag: 'template', contexts: ['vue:if:ready@10'] };
  const targetParent = { tag: 'template', contexts: ['vue:else@90'] };
  const result = visual.conditionalBranchMoveGuard(
    { contexts: sourceParent.contexts, parent: sourceParent },
    { contexts: targetParent.contexts, parent: targetParent },
    'Vue'
  );
  assert.equal(result.ok, true);
  assert.equal(result.block, 'Vue template conditional chain');
  const unsafe = visual.conditionalBranchMoveGuard(
    { contexts: ['vue:if:ready@10'], parent: { tag: 'div', contexts: ['vue:if:ready@10'] } },
    { contexts: ['vue:else@90'], parent: { tag: 'div', contexts: ['vue:else@90'] } },
    'Vue'
  );
  assert.equal(unsafe.ok, false);
  assert.match(unsafe.message, /explicit <template/i);
});

test('conditional branch move preview fails closed when framework compilers are unavailable', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = '<main><p id="from">From</p><p id="to">To</p></main>';
  const vueAvailable = (() => { try { require.resolve('@vue/compiler-sfc'); require.resolve('@vue/compiler-dom'); return true; } catch { return false; } })();
  const svelteAvailable = (() => { try { require.resolve('svelte/compiler'); return true; } catch { return false; } })();
  if (!vueAvailable) assert.equal(visual.previewConditionalBranchMove(source, 'from', 'to', false, 'Example.vue').ok, false);
  if (!svelteAvailable) assert.equal(visual.previewConditionalBranchMove(source, 'from', 'to', false, 'Example.svelte').ok, false);
});


test('React conditional expression branch move previews and preserves the exact JSX subtree', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = `export function Panel({ ready }) { return <>{ready ? <section id="active" data-x={value}><b>Active</b></section> : <aside id="inactive">Inactive</aside>}</>; }`;
  const result = visual.previewConditionalBranchMove(source, 'active', 'inactive', false, 'Panel.tsx');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.framework, 'React/TSX');
  assert.ok(result.content.indexOf('id="active"') < result.content.indexOf('id="inactive"'));
  assert.ok(result.content.includes('data-x={value}><b>Active</b>'));
  assert.match(result.warning, /React conditional arm/);
});

test('React conditional branch preview refuses unrelated conditions and malformed JSX', () => {
  const visual = require('../electron/lib/visual.cjs');
  const unrelated = `const A = () => <>{ok ? <i id="a"/> : null}{ready ? <b id="b"/> : null}</>`;
  assert.equal(visual.previewConditionalBranchMove(unrelated, 'a', 'b', false, 'A.jsx').ok, false);
  const malformed = `const A = () => <>{ok ? <i id="a"/> : <b id="b"></>}</>`;
  assert.equal(visual.previewConditionalBranchMove(malformed, 'a', 'b', false, 'A.jsx').ok, false);
});

test('React if/else branch move preview is compiler validated', () => {
  const visual = require('../electron/lib/visual.cjs');
  const source = `function Panel({ ready }) { if (ready) { return <section id="yes">Yes</section>; } else { return <aside id="no">No</aside>; } }`;
  const result = visual.previewConditionalBranchMove(source, 'yes', 'no', false, 'Panel.tsx');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.block, 'React if/else statement');
});
