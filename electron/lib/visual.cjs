function validateStylesheet(css) {
  if (typeof css !== 'string' || Buffer.byteLength(css, 'utf8') > 2 * 1024 * 1024) return { ok: false, message: 'Stylesheet must be text under 2 MB.' };
  let depth = 0, quote = '', escaped = false, comment = false;
  for (let i = 0; i < css.length; i++) {
    const c = css[i], n = css[i + 1];
    if (comment) { if (c === '*' && n === '/') { comment = false; i++; } continue; }
    if (quote) { if (escaped) { escaped = false; continue; } if (c === '\\') { escaped = true; continue; } if (c === quote) quote = ''; continue; }
    if (c === '/' && n === '*') { comment = true; i++; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (depth < 0) return { ok: false, message: 'CSS has an unmatched closing brace.' };
  }
  if (depth !== 0 || quote || comment) return { ok: false, message: 'CSS appears incomplete (unclosed brace, string or comment).' };
  return { ok: true };
}
function validateSourceTextEdit(file, oldText, newText) {
  if (typeof file !== 'string' || !/\.(tsx?|jsx?|vue|svelte|html)$/i.test(file)) return { ok: false, message: 'Only supported text source files can be edited from the visual inspector.' };
  if (typeof oldText !== 'string' || !oldText.trim() || oldText.length > 2000) return { ok: false, message: 'Original text must be non-empty and under 2,000 characters.' };
  if (typeof newText !== 'string' || newText.length > 2000) return { ok: false, message: 'Replacement text must be under 2,000 characters.' };
  if (oldText === newText) return { ok: false, message: 'Replacement text is unchanged.' };
  return { ok: true };
}
function replaceUniqueSourceText(source, oldText, newText) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 1024 * 1024) return { ok: false, message: 'Source file must be text under 1 MB.' };
  let first = source.indexOf(oldText);
  if (first < 0) return { ok: false, message: 'Exact text was not found in this source file. No changes were made.' };
  if (source.indexOf(oldText, first + oldText.length) >= 0) return { ok: false, message: 'Text occurs more than once in this file. Refusing an ambiguous edit.' };
  return { ok: true, content: source.slice(0, first) + newText + source.slice(first + oldText.length) };
}

function moveNodeAcrossParents(source, dragged, target, after, label) {
  // Moving a node into its own descendant would create invalid recursive markup.
  for (let p = target.parent; p; p = p.parent) {
    if (p === dragged) return { ok: false, message: 'Cannot move an element into itself or one of its descendants.' };
  }
  if (!Number.isInteger(dragged.start) || !Number.isInteger(dragged.end) || dragged.end <= dragged.start || !Number.isInteger(target.start) || !Number.isInteger(target.end)) {
    return { ok: false, message: 'Source ranges are incomplete; cross-parent movement was refused.' };
  }
  const snippet = source.slice(dragged.start, dragged.end);
  let insertion = after ? target.end : target.start;
  // Remove first, then account for the shifted insertion offset.
  let content = source.slice(0, dragged.start) + source.slice(dragged.end);
  if (dragged.start < insertion) insertion -= dragged.end - dragged.start;
  content = content.slice(0, insertion) + snippet + content.slice(insertion);
  if (content === source) return { ok: false, message: 'The element is already in that position.' };
  return { ok: true, content, message: `${label} element moved into the target's parent in source.` };
}

function reorderHtmlSiblingElements(source, draggedId, targetId, after = false) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok: false, message: 'HTML source must be text under 2 MB.' };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(draggedId || '')) || !/^[A-Za-z][\w:.-]{0,127}$/.test(String(targetId || '')) || draggedId === targetId) return { ok: false, message: 'Both dragged and target elements need distinct, valid HTML id attributes.' };
  const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  const root = { tag: '#root', children: [], start: -1, openEnd: 0, closeStart: source.length, end: source.length };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<![^>]*>|<\/?[A-Za-z][^>]*>/g;
  let match;
  while ((match = token.exec(source))) {
    const raw = match[0];
    if (raw.startsWith('<!--') || raw.startsWith('<!')) continue;
    const closing = /^<\//.test(raw);
    const tagMatch = raw.match(/^<\/?\s*([A-Za-z][\w:-]*)/);
    if (!tagMatch) continue;
    const tag = tagMatch[1].toLowerCase();
    if (closing) {
      let index = stack.length - 1;
      while (index > 0 && stack[index].tag !== tag) index--;
      if (index === 0 || index !== stack.length - 1) return { ok: false, message: 'Malformed HTML nesting; no layout changes were made.' };
      const node = stack[index]; node.closeStart = match.index; node.end = token.lastIndex;
      stack.length = index;
      continue;
    }
    const idMatch = raw.match(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const selfClosing = /\/\s*>$/.test(raw) || voidTags.has(tag);
    const node = { tag, id: idMatch ? (idMatch[1] ?? idMatch[2] ?? idMatch[3] ?? '') : '', start: match.index, openEnd: token.lastIndex, closeStart: token.lastIndex, end: token.lastIndex, parent: stack[stack.length - 1], children: [] };
    node.parent.children.push(node);
    if (!selfClosing) {
      if (tag === 'script' || tag === 'style') {
        const closeRe = new RegExp('</\\s*' + tag + '\\s*>', 'ig'); closeRe.lastIndex = token.lastIndex;
        const close = closeRe.exec(source);
        if (!close) return { ok: false, message: `Unclosed <${tag}> block; no layout changes were made.` };
        node.closeStart = close.index; node.end = closeRe.lastIndex; token.lastIndex = closeRe.lastIndex;
      } else stack.push(node);
    }
  }
  if (stack.length !== 1) return { ok: false, message: 'HTML contains an unclosed element; no layout changes were made.' };
  const all = [];
  const visit = n => { for (const child of n.children) { all.push(child); visit(child); } };
  visit(root);
  const dragged = all.filter(n => n.id === draggedId), target = all.filter(n => n.id === targetId);
  if (dragged.length !== 1 || target.length !== 1) return { ok: false, message: 'Each element id must occur exactly once in this HTML file.' };
  if (dragged[0].parent !== target[0].parent) return moveNodeAcrossParents(source, dragged[0], target[0], after, 'HTML');
  const siblings = dragged[0].parent.children.slice().sort((a,b)=>a.start-b.start);
  if (siblings.length < 2) return { ok: false, message: 'The selected parent has no reorderable sibling elements.' };
  for (let i=0;i<siblings.length-1;i++) {
    const gap = source.slice(siblings[i].end, siblings[i+1].start);
    if (gap.trim()) return { ok: false, message: 'This parent contains text or markup between child elements. Safe automatic reordering is unavailable.' };
  }
  const first = siblings[0], last = siblings[siblings.length-1];
  const prefix = source.slice(dragged[0].parent.openEnd ?? 0, first.start);
  const suffix = source.slice(last.end, dragged[0].parent.closeStart ?? source.length);
  const chunks = siblings.map((node,i)=>({node, text: (i ? source.slice(siblings[i-1].end, node.start) : '') + source.slice(node.start, node.end)}));
  const from = chunks.findIndex(x=>x.node===dragged[0]);
  const [moving] = chunks.splice(from,1);
  const targetIndex = chunks.findIndex(x=>x.node===target[0]);
  chunks.splice(targetIndex + (after ? 1 : 0),0,moving);
  const replacement = prefix + chunks.map(x=>x.text).join('') + suffix;
  const parentStart = dragged[0].parent === root ? 0 : dragged[0].parent.openEnd;
  const parentEnd = dragged[0].parent === root ? source.length : dragged[0].parent.closeStart;
  const oldInner = source.slice(parentStart,parentEnd);
  if (oldInner === replacement) return { ok: false, message: 'The elements are already in that order.' };
  return { ok: true, content: source.slice(0,parentStart) + replacement + source.slice(parentEnd), message: 'HTML sibling order updated in source.' };
}

function reorderJsxSiblingElementsLegacy(source, draggedId, targetId, after = false) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok: false, message: 'JSX/TSX source must be text under 2 MB.' };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(draggedId || '')) || !/^[A-Za-z][\w:.-]{0,127}$/.test(String(targetId || '')) || draggedId === targetId) return { ok: false, message: 'Both dragged and target elements need distinct, valid literal id attributes.' };
  const root = { tag: '#root', children: [], start: -1, openEnd: 0, closeStart: source.length, end: source.length };
  const stack = [root];
  let i = 0;
  while (i < source.length) {
    if (stack.length > 1 && source[i] === '{') {
      let depth=1, q='', esc=false, k=i+1;
      for (; k<source.length && depth>0; k++) { const c=source[k]; if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)q='';continue;} if(c==='\"'||c==="'"||c==='`'){q=c;continue;} if(c==='{')depth++; else if(c==='}')depth--; }
      if(depth!==0)return {ok:false,message:'Unclosed JSX expression; no source changes were made.'}; i=k; continue;
    }
    if (stack.length === 1) {
      if (source.startsWith('//', i)) { const end=source.indexOf('\n',i+2); i=end<0?source.length:end+1; continue; }
      if (source.startsWith('/*', i)) { const end=source.indexOf('*/',i+2); if(end<0)return {ok:false,message:'Unclosed source comment; no layout changes were made.'}; i=end+2; continue; }
      if (source[i] === '\"' || source[i] === "'" || source[i] === '`') { const q=source[i++]; let esc=false; while(i<source.length){const c=source[i++];if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)break;} continue; }
    }
    if (source[i] !== '<') { i++; continue; }
    const at = i;
    if (stack.length === 1) {
      const prefix=source.slice(0,at).trimEnd();
      if (prefix && !/(?:\breturn|\bdefault|=>|=|\(|\[|\{|,|:|\?|&&|\|\|)$/.test(prefix)) { i++; continue; }
    }
    if (source.startsWith('<!--', at)) { const end = source.indexOf('-->', at + 4); if (end < 0) return { ok:false, message:'Unclosed JSX comment; no layout changes were made.' }; i=end+3; continue; }
    let j = at + 1, closing = false;
    if (source[j] === '/') { closing = true; j++; }
    let tag = '';
    if (source[j] === '>') { tag = '#fragment'; j++; }
    else {
      const m = source.slice(j).match(/^([A-Za-z_$][\w$.:!-]*)/);
      if (!m) { i = at + 1; continue; }
      tag = m[1]; j += tag.length;
      if (source[j] && !/[\s/>]/.test(source[j])) { i = at + 1; continue; }
    }
    let quote = '', escaped = false, braces = 0, end = tag === '#fragment' && source[j-1] === '>' ? j : -1;
    for (let k = j; end < 0 && k < source.length; k++) {
      const c = source[k];
      if (quote) { if (escaped) escaped=false; else if (c==='\\') escaped=true; else if (c===quote) quote=''; continue; }
      if (c==='"' || c==="'") { quote=c; continue; }
      if (c==='{') { braces++; continue; }
      if (c==='}') { braces=Math.max(0,braces-1); continue; }
      if (c==='>' && braces===0) { end=k+1; break; }
    }
    if (end < 0) return { ok:false, message:'Could not safely parse a JSX opening/closing tag. No source changes were made.' };
    const raw = source.slice(at,end);
    if (closing) {
      const closeTag = tag === '#fragment' ? '#fragment' : tag;
      if (stack.length < 2 || stack[stack.length-1].tag !== closeTag) return { ok:false, message:'JSX nesting is ambiguous or malformed. No source changes were made.' };
      const node=stack.pop(); node.closeStart=at; node.end=end;
    } else {
      const selfClosing = /\/\s*>$/.test(raw);
      const idMatch = raw.match(/(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)')(?=\s|\/?>)/);
      const node={tag,id:idMatch?(idMatch[1]??idMatch[2]??''):'',start:at,openEnd:end,closeStart:end,end,parent:stack[stack.length-1],children:[]};
      node.parent.children.push(node);
      if (!selfClosing && tag !== '#fragment') stack.push(node);
      else if (!selfClosing && tag === '#fragment') stack.push(node);
    }
    i=end;
  }
  if (stack.length !== 1) return { ok:false, message:'JSX contains an unclosed element or a TypeScript/JSX construct that cannot be safely distinguished. No source changes were made.' };
  const all=[]; const visit=n=>{ for(const child of n.children){all.push(child);visit(child);} }; visit(root);
  const dragged=all.filter(n=>n.id===draggedId), target=all.filter(n=>n.id===targetId);
  if(dragged.length!==1||target.length!==1)return {ok:false,message:'Each selected JSX element must have one unique literal id attribute in this source file.'};
  if(dragged[0].parent!==target[0].parent)return moveNodeAcrossParents(source,dragged[0],target[0],after,'JSX/TSX');
  const siblings=dragged[0].parent.children.slice().sort((a,b)=>a.start-b.start);
  if(siblings.length<2)return {ok:false,message:'The selected JSX parent has no reorderable sibling elements.'};
  for(let n=0;n<siblings.length-1;n++) if(source.slice(siblings[n].end,siblings[n+1].start).trim()) return {ok:false,message:'This JSX parent contains text, expressions or comments between children. Safe automatic reordering is unavailable.'};
  const parent=dragged[0].parent;
  const first=siblings[0],last=siblings[siblings.length-1];
  const prefix=source.slice(parent.openEnd,first.start),suffix=source.slice(last.end,parent.closeStart);
  const chunks=siblings.map((node,n)=>({node,text:(n?source.slice(siblings[n-1].end,node.start):'')+source.slice(node.start,node.end)}));
  const from=chunks.findIndex(x=>x.node===dragged[0]); const [moving]=chunks.splice(from,1);
  const targetIndex=chunks.findIndex(x=>x.node===target[0]); chunks.splice(targetIndex+(after?1:0),0,moving);
  const replacement=prefix+chunks.map(x=>x.text).join('')+suffix;
  const start=parent===root?0:parent.openEnd, finish=parent===root?source.length:parent.closeStart;
  if(source.slice(start,finish)===replacement)return {ok:false,message:'The JSX elements are already in that order.'};
  return {ok:true,content:source.slice(0,start)+replacement+source.slice(finish),message:'JSX/TSX sibling order updated in source.'};
}


function findIndexedNode(tree, id) {
  let found = null, count = 0;
  function visit(nodes, parent = null) {
    for (const node of nodes || []) {
      if (node.id === id) { found = { node, parent }; count++; }
      visit(node.children, node);
    }
  }
  visit(tree);
  return { ...found, count };
}
function jsxSubtreeFingerprint(node) {
  if (!node) return null;
  return {
    tag: node.tag,
    nodeKind: node.nodeKind,
    attributes: (node.attributes || []).map(a => [a.name, a.valueKind, a.value]),
    children: (node.children || []).map(jsxSubtreeFingerprint)
  };
}
function reorderJsxSiblingElements(source, draggedId, targetId, after = false) {
  const before = indexJsxWithTypeScriptAst(source, 'visual-edit.tsx');
  if (!before.ok || before.diagnostics?.length) return { ok: false, message: 'The TypeScript JSX parser could not validate the original file. No layout change was made.' };
  const draggedBefore = findIndexedNode(before.tree, draggedId);
  const targetBefore = findIndexedNode(before.tree, targetId);
  if (draggedBefore.count !== 1 || targetBefore.count !== 1) return { ok: false, message: 'Both selected elements must have unique literal IDs in a compiler-validated JSX tree.' };
  const moved = reorderJsxSiblingElementsLegacy(source, draggedId, targetId, after);
  if (!moved.ok) return moved;
  const afterIndex = indexJsxWithTypeScriptAst(moved.content, 'visual-edit.tsx');
  if (!afterIndex.ok || afterIndex.diagnostics?.length) return { ok: false, message: 'The proposed move did not pass TypeScript JSX syntax validation. Original source was left unchanged.' };
  const draggedAfter = findIndexedNode(afterIndex.tree, draggedId);
  const targetAfter = findIndexedNode(afterIndex.tree, targetId);
  if (draggedAfter.count !== 1 || targetAfter.count !== 1 || draggedAfter.parent !== targetAfter.parent) {
    return { ok: false, message: 'The proposed move did not produce the expected component parent relationship. Original source was left unchanged.' };
  }
  if (JSON.stringify(jsxSubtreeFingerprint(draggedBefore.node)) !== JSON.stringify(jsxSubtreeFingerprint(draggedAfter.node))) {
    return { ok: false, message: 'The moved component subtree or its dynamic properties changed during transformation. Original source was left unchanged.' };
  }
  return { ...moved, message: 'JSX/TSX move passed TypeScript AST validation. The complete component subtree and its dynamic properties were preserved.' };
}

function updateUniqueElementAttribute(source, elementId, attributeName, newValue) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok:false, message:'Source must be text under 2 MB.' };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(elementId || ''))) return { ok:false, message:'A unique literal element id is required.' };
  if (!/^(?:class|className|title|alt|role|aria-[a-z0-9-]+|data-[a-z0-9-]+)$/.test(String(attributeName || ''))) return { ok:false, message:'Only class, title, alt, role, aria-* and data-* attributes can be edited here.' };
  if (typeof newValue !== 'string' || newValue.length > 1000) return { ok:false, message:'Property value must be text under 1,000 characters.' };
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(newValue)) return { ok:false, message:'Property value contains unsupported control characters.' };
  const wantedAttr = attributeName === 'class' ? ['class','className'] : attributeName === 'className' ? ['className','class'] : [attributeName];
  const tags=[]; let i=0, quote='', comment=false;
  while(i<source.length){
    if(source.startsWith('<!--',i)){const e=source.indexOf('-->',i+4);i=e<0?source.length:e+3;continue;}
    if(source.startsWith('//',i)){const e=source.indexOf('\n',i+2);i=e<0?source.length:e+1;continue;}
    if(source.startsWith('/*',i)){const e=source.indexOf('*/',i+2);i=e<0?source.length:e+2;continue;}
    if(source[i]==='"'||source[i]==="'"||source[i]==='`'){const q=source[i++];let esc=false;while(i<source.length){const c=source[i++];if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)break;}continue;}
    if(source[i]==='<' && /[A-Za-z]/.test(source[i+1]||'')){
      const start=i;let j=i+1,q='',brace=0,esc=false;
      for(;j<source.length;j++){const c=source[j];if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q='';continue;}if(c==='"'||c==="'"){q=c;continue;}if(c==='{'){brace++;continue;}if(c==='}'&&brace){brace--;continue;}if(c==='>'&&brace===0){j++;break;}}
      if(j<=source.length&&source[j-1]==='>')tags.push({start,end:j,raw:source.slice(start,j)});
      i=Math.max(j,start+1);continue;
    }
    i++;
  }
  const idEsc = elementId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idRe = new RegExp("(?:^|\\s)id\\s*=\\s*([\"'])" + idEsc + "\\1(?=\\s|/?>)");
  const idMatches = tags.filter(t => idRe.test(t.raw));
  if(idMatches.length!==1)return {ok:false,matched:idMatches.length>0,message:idMatches.length?'Element id is not unique in this source file.':'No matching literal id element was found in this source file.'};
  const tag=idMatches[0], escaped=wantedAttr.join('|');
  const attrRe = new RegExp("(^|\\s)(" + escaped + ")\\s*=\\s*([\"'])([\\s\\S]*?)\\3(?=\\s|/?>)");
  const match=attrRe.exec(tag.raw);
  const quoteChar=match?.[3]||'"';
  const safeValue=newValue.replace(/&/g,'&amp;').replace(quoteChar==='"'?/"/g:/'/g,quoteChar==='"'?'&quot;':'&#39;');
  let updated;
  if(match){
    if(match[4]===newValue)return {ok:false,matched:true,message:'The selected property already has that value.'};
    const at=match.index+match[1].length+match[2].length+match[0].slice(match[1].length+match[2].length).indexOf(quoteChar)+1;
    const valueStart=tag.start+at;
    updated=source.slice(0,valueStart)+safeValue+source.slice(valueStart+match[4].length);
  } else {
    const insertAt=tag.end-1-(/\/\s*>$/.test(tag.raw)?1:0);
    updated=source.slice(0,insertAt)+` ${attributeName}="${safeValue}"`+source.slice(insertAt);
  }
  return {ok:true,matched:true,content:updated,message:`Updated ${attributeName} for #${elementId}.`};
}

function updateDynamicElementAttribute(source, elementId, attributeName, expression, framework = 'auto') {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok:false, message:'Source must be text under 2 MB.' };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(elementId || ''))) return { ok:false, message:'A unique literal element id is required.' };
  if (!/^[A-Za-z_:][\w:.-]{0,127}$/.test(String(attributeName || '')) || /^(?:id|key|ref|on[A-Z]|on[a-z])/i.test(attributeName)) return { ok:false, message:'This property is not supported for dynamic editing.' };
  if (typeof expression !== 'string' || !expression.trim() || expression.length > 1000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F;]/.test(expression)) return { ok:false, message:'Enter one JavaScript expression under 1,000 characters (no statements or control characters).' };
  try { new Function(`return (${expression});`); } catch { return {ok:false,message:'The replacement is not a syntactically valid JavaScript expression.'}; }
  const tags=[]; let i=0;
  while(i<source.length){
    if(source.startsWith('<!--',i)){const e=source.indexOf('-->',i+4);i=e<0?source.length:e+3;continue;}
    if(source.startsWith('//',i)){const e=source.indexOf('\n',i+2);i=e<0?source.length:e+1;continue;}
    if(source.startsWith('/*',i)){const e=source.indexOf('*/',i+2);i=e<0?source.length:e+2;continue;}
    if(source[i]==='"'||source[i]==="'"||source[i]==='`'){const q=source[i++];let esc=false;while(i<source.length){const c=source[i++];if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)break;}continue;}
    if(source[i]==='<' && /[A-Za-z]/.test(source[i+1]||'')){
      const start=i;let j=i+1,q='',brace=0,esc=false;
      for(;j<source.length;j++){const c=source[j];if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)q='';continue;}if(c==='"'||c==="'"){q=c;continue;}if(c==='{'){brace++;continue;}if(c==='}'&&brace){brace--;continue;}if(c==='>'&&brace===0){j++;break;}}
      if(j<=source.length&&source[j-1]==='>')tags.push({start,end:j,raw:source.slice(start,j)});i=Math.max(j,start+1);continue;
    } i++;
  }
  const escId=elementId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const idRe=new RegExp(`(?:^|\\s)id\\s*=\\s*([\"'])${escId}\\1(?=\\s|/?>)`);
  const matches=tags.filter(t=>idRe.test(t.raw));
  if(matches.length!==1)return {ok:false,matched:matches.length>0,message:matches.length?'Element id is not unique in this source file.':'No matching literal id element was found.'};
  const tag=matches[0];
  const candidates = framework==='Vue' ? [`:${attributeName}`,`v-bind:${attributeName}`] : [attributeName];
  let found=null;
  for(const attr of candidates){
    const escaped=attr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*([\"'])([\\s\\S]*?)\\1(?=\\s|/?>)|(?:^|\\s)${escaped}\\s*=\\s*\\{`);
    const m=re.exec(tag.raw); if(m){
      if(m[1]) found={kind:'quoted',match:m,attr};
      else {
        const open=m.index+m[0].lastIndexOf('{');let depth=1,q='',esc=false,k=open+1;
        for(;k<tag.raw.length&&depth;k++){const c=tag.raw[k];if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)q='';continue;}if(c==='"'||c==="'"||c==='`'){q=c;continue;}if(c==='{')depth++;else if(c==='}')depth--;}
        if(depth===0)found={kind:'brace',start:open+1,end:k-1,attr};
      }
      break;
    }
  }
  if(!found || (found.kind==='quoted' && framework!=='Vue'))return {ok:false,matched:true,message:'The selected property is not currently a dynamic expression. Literal-to-expression conversion is intentionally not automatic.'};
  let start,end;
  if(found.kind==='quoted'){start=found.match.index+found.match[0].indexOf(found.match[2]);end=start+found.match[2].length;start+=tag.start;end+=tag.start;}
  else {start=tag.start+found.start;end=tag.start+found.end;}
  const old=source.slice(start,end);
  if(old.trim()===expression.trim())return {ok:false,matched:true,message:'The expression is unchanged.'};
  const replacement=found.kind==='quoted'?expression.replace(/&/g,'&amp;').replace(/"/g,'&quot;'):expression;
  return {ok:true,matched:true,content:source.slice(0,start)+replacement+source.slice(end),message:`Updated dynamic ${attributeName} expression for #${elementId}.`};
}

function loadTypeScriptCompiler() {
  try { return require('typescript'); } catch {}
  // The packaged application declares TypeScript as a production dependency.
  // This fallback also lets the source tests use a machine-wide TypeScript install.
  try {
    const path = require('path');
    const candidate = path.resolve(path.dirname(process.execPath), '../lib/node_modules/typescript');
    return require(candidate);
  } catch {}
  return null;
}

function indexJsxWithTypeScriptAst(source, file = '') {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) {
    return { ok: false, message: 'Source must be text under 2 MB.', elements: [], tree: [] };
  }
  const ts = loadTypeScriptCompiler();
  if (!ts) return { ok: false, message: 'TypeScript compiler API is unavailable. Install project dependencies before building the source component tree.', elements: [], tree: [] };
  const scriptKind = /\.tsx$/i.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const sourceFile = ts.createSourceFile(file || 'visual.jsx', source, ts.ScriptTarget.Latest, true, scriptKind);
  const elements = [];
  const roots = [];
  const nodeMap = new Map();
  const diagnostics = (sourceFile.parseDiagnostics || []).map(d => ({
    message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
    line: sourceFile.getLineAndCharacterOfPosition(d.start || 0).line + 1
  }));

  function componentOwner(node) {
    let current = node.parent;
    while (current && current !== sourceFile) {
      if (ts.isFunctionDeclaration(current) && current.name && /^[A-Z]/.test(current.name.text)) return current.name.text;
      if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name) && /^[A-Z]/.test(current.name.text)) return current.name.text;
      if (ts.isClassDeclaration(current) && current.name && /^[A-Z]/.test(current.name.text)) return current.name.text;
      current = current.parent;
    }
    return null;
  }
  function tagName(tag) {
    if (ts.isIdentifier(tag)) return tag.text;
    if (ts.isPropertyAccessExpression(tag)) return tag.getText(sourceFile);
    if (ts.isJsxNamespacedName(tag)) return tag.getText(sourceFile);
    return tag.getText(sourceFile);
  }
  function readAttributes(attrs) {
    const out = [];
    for (const prop of attrs.properties) {
      if (!ts.isJsxAttribute(prop)) continue;
      const name = prop.name.getText(sourceFile);
      let valueKind = 'boolean', value = '';
      if (prop.initializer && ts.isStringLiteral(prop.initializer)) { valueKind = 'literal'; value = prop.initializer.text; }
      else if (prop.initializer && ts.isJsxExpression(prop.initializer)) { valueKind = prop.initializer.expression ? 'expression' : 'empty-expression'; value = prop.initializer.getText(sourceFile); }
      else if (prop.initializer) { valueKind = 'other'; value = prop.initializer.getText(sourceFile); }
      out.push({ name, valueKind, value });
    }
    return out;
  }
  function jsxBranchInfo(node) {
    const found = [];
    const within = (candidate, ancestor) => { for (let cur = candidate; cur && cur !== ancestor; cur = cur.parent) if (cur.parent === ancestor) return cur; return null; };
    let directRoot = null;
    for (let ancestor = node.parent; ancestor && ancestor !== sourceFile; ancestor = ancestor.parent) {
      if (ts.isConditionalExpression(ancestor)) {
        const branch = within(node, ancestor);
        if (branch === ancestor.whenTrue) { found.push(`react:conditional:${ancestor.condition.getText(sourceFile)}:true`); if (branch === node) directRoot = node; }
        else if (branch === ancestor.whenFalse) { found.push(`react:conditional:${ancestor.condition.getText(sourceFile)}:false`); if (branch === node) directRoot = node; }
      } else if (ts.isIfStatement(ancestor)) {
        const branch = within(node, ancestor);
        if (branch === ancestor.thenStatement || branch === ancestor.elseStatement) {
          const arm = branch === ancestor.thenStatement ? 'then' : 'else';
          found.push(`react:if:${ancestor.expression.getText(sourceFile)}:${arm}`);
          if (branch === node) directRoot = node;
          else if (ts.isBlock(branch)) {
            const returns = branch.statements.filter(ts.isReturnStatement);
            if (returns.length === 1 && returns[0].expression === node) directRoot = node;
          } else if (ts.isReturnStatement(branch) && branch.expression === node) directRoot = node;
        }
      }
    }
    return { contexts: found.reverse(), branchRoot: directRoot };
  }
  function visit(node, parentVisual = null) {
    let visualParent = parentVisual;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tagNode = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName;
      const name = tagName(tagNode);
      const attrs = readAttributes(ts.isJsxElement(node) ? node.openingElement.attributes : node.attributes);
      const idAttr = attrs.find(a => a.name === 'id');
      const branchInfo = jsxBranchInfo(node);
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const component = componentOwner(node);
      const custom = /^[A-Z]/.test(name) || name.includes('.');
      const item = {
        tag: name, id: idAttr?.valueKind === 'literal' ? idAttr.value : '',
        dynamicId: Boolean(idAttr && idAttr.valueKind !== 'literal'),
        line, start: node.getStart(sourceFile), end: node.end,
        component, framework: scriptKind === ts.ScriptKind.TSX ? 'React/TSX' : 'React/JSX',
        nodeKind: custom ? 'component' : 'element', attributes: attrs, contexts: branchInfo.contexts, branchRoot: branchInfo.branchRoot ? { start: branchInfo.branchRoot.getStart(sourceFile), end: branchInfo.branchRoot.end } : null,
        sourceMapping: idAttr?.valueKind === 'literal' ? 'typescript-compiler-ast' : idAttr ? 'dynamic-id-blocked' : 'typescript-compiler-ast-no-id',
        editable: idAttr?.valueKind === 'literal', children: []
      };
      elements.push(item);
      if (parentVisual) parentVisual.children.push(item); else roots.push(item);
      nodeMap.set(node, item);
      visualParent = item;
    } else if (ts.isJsxFragment(node)) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const item = { tag: 'Fragment', id: '', dynamicId: false, line, start: node.getStart(sourceFile), end: node.end, component: componentOwner(node), framework: scriptKind === ts.ScriptKind.TSX ? 'React/TSX' : 'React/JSX', nodeKind: 'fragment', attributes: [], sourceMapping: 'typescript-compiler-ast', editable: false, children: [] };
      elements.push(item);
      if (parentVisual) parentVisual.children.push(item); else roots.push(item);
      nodeMap.set(node, item);
      visualParent = item;
    }
    ts.forEachChild(node, child => visit(child, visualParent));
  }
  visit(sourceFile, null);
  const idCounts = new Map();
  for (const item of elements) if (item.id) idCounts.set(item.id, (idCounts.get(item.id) || 0) + 1);
  for (const item of elements) {
    if (item.id && idCounts.get(item.id) > 1) { item.editable = false; item.sourceMapping = 'duplicate-id-blocked'; }
  }
  if (diagnostics.length) {
    for (const item of elements) {
      item.editable = false;
      if (item.sourceMapping !== 'duplicate-id-blocked') item.sourceMapping = 'parse-error-blocked';
    }
  }
  const components = new Set(elements.map(x => x.component).filter(Boolean));
  return {
    ok: true, framework: scriptKind === ts.ScriptKind.TSX ? 'React/TSX' : 'React/JSX',
    parser: 'TypeScript compiler AST', elements, tree: roots, diagnostics,
    summary: {
      total: elements.length, editable: elements.filter(x => x.editable).length,
      duplicates: [...idCounts].filter(([, count]) => count > 1).map(([id]) => id),
      dynamicIds: elements.filter(x => x.dynamicId).length, components: components.size,
      parseErrors: diagnostics.length
    },
    note: diagnostics.length
      ? 'Parsed with the TypeScript compiler AST, but syntax diagnostics exist. Review the listed diagnostics before editing.'
      : 'React JSX/TSX elements are indexed from the TypeScript compiler AST with nested parent-child relationships and exact source ranges. Only unique literal id attributes are directly editable.'
  };
}

function buildConservativeMarkupTree(source, file = '') {
  const root = { children: [] }, stack = [root], elements = [];
  const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  const token = /<!--[\s\S]*?-->|<![^>]*>|<\/?[A-Za-z][^>]*>/g;
  let match, malformed = false;
  while ((match = token.exec(source))) {
    const raw = match[0];
    if (raw.startsWith('<!--') || raw.startsWith('<!')) continue;
    const closing = /^<\//.test(raw);
    const name = raw.match(/^<\/?\s*([A-Za-z][\w:.-]*)/);
    if (!name) continue;
    const tag = name[1], lower = tag.toLowerCase();
    if (closing) {
      let index = stack.length - 1;
      while (index > 0 && stack[index].tag.toLowerCase() !== lower) index--;
      if (index === 0 || index !== stack.length - 1) { malformed = true; break; }
      stack[index].end = token.lastIndex;
      stack.length = index;
      continue;
    }
    const idMatch = raw.match(/(?:^|\s)id\s*=\s*(["'])(.*?)\1(?=\s|\/?>)/s);
    const dynamicId = /(?:^|\s)(?::id|v-bind:id|\bid)\s*=\s*\{/.test(raw) || /(?:^|\s)(?::id|v-bind:id)\s*=/.test(raw);
    const line = source.slice(0, match.index).split('\n').length;
    const item = {
      tag, id: idMatch?.[2] || '', dynamicId, line, start: match.index, end: token.lastIndex,
      component: /^[A-Z]/.test(tag) ? tag : (file.match(/([^/\\]+)\.(vue|svelte)$/i)?.[1] || null),
      framework: /\.vue$/i.test(file) ? 'Vue' : /\.svelte$/i.test(file) ? 'Svelte' : 'HTML',
      nodeKind: /^[A-Z]/.test(tag) ? 'component' : 'element', attributes: [],
      sourceMapping: idMatch ? 'conservative-markup-id' : dynamicId ? 'dynamic-id-blocked' : 'conservative-markup-scan',
      editable: Boolean(idMatch), children: []
    };
    elements.push(item); stack[stack.length - 1].children.push(item);
    const selfClosing = /\/\s*>$/.test(raw) || voidTags.has(lower) || lower === 'script' || lower === 'style';
    if (!selfClosing) stack.push(item);
    if (lower === 'script' || lower === 'style') {
      const closeRe = new RegExp('</\\s*' + lower + '\\s*>', 'ig'); closeRe.lastIndex = token.lastIndex;
      const close = closeRe.exec(source);
      if (!close) { malformed = true; break; }
      item.end = closeRe.lastIndex; token.lastIndex = closeRe.lastIndex;
    }
  }
  if (stack.length !== 1) malformed = true;
  if (malformed) return { tree: [], malformed: true };
  const counts = new Map();
  for (const item of elements) if (item.id) counts.set(item.id, (counts.get(item.id) || 0) + 1);
  for (const item of elements) if (item.id && counts.get(item.id) > 1) { item.editable = false; item.sourceMapping = 'duplicate-id-blocked'; }
  return { tree: root.children, malformed: false };
}


function loadFrameworkCompiler(kind) {
  try { return kind === 'Vue' ? require('@vue/compiler-sfc') : require('svelte/compiler'); } catch { return null; }
}
function indexVueSvelteWithCompiler(source, file, framework) {
  const compiler = loadFrameworkCompiler(framework);
  if (!compiler) {
    const fallback=buildConservativeMarkupTree(source,file), flat=[];
    const collect=(nodes)=>{for(const node of nodes||[]){flat.push(node);collect(node.children);}}; collect(fallback.tree);
    return {ok:true,framework,parser:'conservative-markup-scanner',elements:flat,tree:fallback.tree,diagnostics:[{line:1,message:`Native ${framework} compiler is not installed in this runtime. The displayed tree is a conservative fallback, not compiler-backed. Install package dependencies to enable native AST parsing.`}],summary:{total:flat.length,editable:flat.filter(x=>x.editable).length,duplicates:flat.filter(x=>x.sourceMapping==='duplicate-id-blocked').length},note:`Native ${framework} compiler dependency is unavailable. Conservative fallback only; do not treat this as a compiler-verified source map.`};
  }
  let ast;
  try {
    if (framework === 'Vue') {
      const parsed = compiler.parse(source, { filename:file });
      if (parsed.errors?.length) return {ok:false,framework,parser:'@vue/compiler-sfc AST',message:'Vue single-file component contains compiler errors; editing is blocked.',elements:[],tree:[],diagnostics:parsed.errors.map(e=>({line:1,message:e.message||String(e)}))};
      if (!parsed.descriptor.template) return {ok:true,framework,parser:'@vue/compiler-sfc AST',elements:[],tree:[],diagnostics:[],note:'No Vue template block was found.'};
      const dom = require('@vue/compiler-dom').baseParse(parsed.descriptor.template.content);
      compiler.__templateOffset=parsed.descriptor.template.loc.start.offset;
      ast = dom;
    } else {
      ast = compiler.parse(source, { modern:true });
    }
  } catch (error) {
    return {ok:false,framework,parser:framework==='Vue'?'@vue/compiler-sfc AST':'svelte/compiler AST',message:error.message,elements:[],tree:[],diagnostics:[{line:1,message:error.message}]};
  }
  const roots=[], elements=[];
  const countId = new Map();
  const posLine = (offset)=>source.slice(0,offset||0).split('\n').length;
  function visit(node,parent=null) {
    if (!node || typeof node!=='object') return;
    const type=String(node.type||'');
    const isVueEl=framework==='Vue' && (type==='Element' || node.type===1);
    const isSvelteEl=framework==='Svelte' && (type==='RegularElement'||type==='InlineComponent'||type==='SvelteElement'||type==='Component');
    let nextParent=parent;
    if(isVueEl||isSvelteEl){
      const tag=node.tag||node.name||node.name?.name||'element';
      const vueOffset=framework==='Vue'?(compiler.__templateOffset||0):0;
      const start=(node.loc?.start?.offset ?? node.start ?? 0)+vueOffset;
      const end=(node.loc?.end?.offset ?? node.end ?? start)+vueOffset;
      const attrs=framework==='Vue'?(node.props||[]):(node.attributes||[]);
      const idNode=attrs.find(a=>(a.name||a.name?.name)==='id' || a.type==='Attribute'&&a.name==='id');
      let id='',dynamicId=false;
      if(idNode){
        const value=idNode.value;
        if(typeof value==='string') id=value;
        else if(value && typeof value.content==='string' && (value.type===2 || value.type==='Text')) id=value.content;
        else if(Array.isArray(value) && value.length===1 && (value[0].type==='Text'||value[0].type===2)) id=value[0].data||value[0].raw||'';
        else dynamicId=true;
      }
      const item={tag:String(tag),id,dynamicId,line:posLine(start),start,end,component:/^[A-Z]/.test(String(tag))||String(tag).includes('-')?String(tag):file.split(/[\\/]/).pop().replace(/\.(vue|svelte)$/i,''),framework,nodeKind:/^[A-Z]/.test(String(tag))||String(tag).includes('-')?'component':'element',attributes:attrs.map(a=>({name:a.name?.name||a.name||'',valueKind:a.value?'literal':'expression',value:typeof a.value==='string'?a.value:''})),sourceMapping:id?'native-framework-compiler-ast':dynamicId?'dynamic-id-blocked':'native-framework-compiler-ast-no-id',editable:Boolean(id),children:[]};
      if(id)countId.set(id,(countId.get(id)||0)+1);
      elements.push(item); if(parent)parent.children.push(item);else roots.push(item); nextParent=item;
    }
    for(const [key,value] of Object.entries(node)){
      if(['parent','loc','metadata','comments'].includes(key))continue;
      if(Array.isArray(value)) { for(const child of value) { if(child&&typeof child==='object') visit(child,nextParent); } }
      else if(value&&typeof value==='object') visit(value,nextParent);
    }
  }
  visit(framework==='Vue'?(ast.children||ast):ast.fragment||ast);
  for(const item of elements)if(item.id&&countId.get(item.id)>1){item.editable=false;item.sourceMapping='duplicate-id-blocked';}
  return {ok:true,framework,parser:framework==='Vue'?'@vue/compiler-sfc AST':'svelte/compiler AST',elements,tree:roots,diagnostics:[],summary:{total:elements.length,editable:elements.filter(e=>e.editable).length,duplicates:[...countId].filter(([,n])=>n>1).map(([id])=>id)},note:`${framework} source tree generated from its native compiler AST. Exact source offsets are recorded; only unique static literal id attributes are direct-edit candidates.`};
}


function parseVueSvelteDocument(source, file, framework) {
  if (framework === 'Vue') {
    const sfc = require('@vue/compiler-sfc');
    const dom = require('@vue/compiler-dom');
    const parsed = sfc.parse(source, { filename: file });
    if (parsed.errors?.length) throw new Error(parsed.errors.map(e => e.message || String(e)).join('; '));
    const template = parsed.descriptor.template;
    if (!template) throw new Error('Vue file has no template block.');
    const ast = dom.baseParse(template.content);
    const offset = template.loc.start.offset;
    // Compiler validation catches malformed directives and template syntax.
    const compiled = sfc.compileTemplate({ source: template.content, filename: file, id: 'pbc-visual-validation' });
    if (compiled.errors?.length) throw new Error(compiled.errors.map(e => e.message || String(e)).join('; '));
    return { ast, offset, parser: '@vue/compiler-sfc + compiler-dom AST' };
  }
  const compiler = require('svelte/compiler');
  const ast = compiler.parse(source, { modern: true });
  // A full compile validates directive/conditional syntax as well as parsing.
  const compiled = compiler.compile(source, { filename: file, generate: 'client' });
  if (compiled.warnings?.some(w => w.code === 'parse-error')) throw new Error('Svelte compiler reported a parse error.');
  return { ast, offset: 0, parser: 'svelte/compiler AST + compile validation' };
}
function frameworkStaticId(node, framework) {
  const attrs = framework === 'Vue' ? (node.props || []) : (node.attributes || []);
  for (const attr of attrs) {
    const name = typeof attr.name === 'string' ? attr.name : attr.name?.name;
    if (name !== 'id' || attr.directive) continue;
    const value = attr.value;
    if (typeof value === 'string') return value;
    if (value && typeof value.content === 'string') return value.content;
    if (Array.isArray(value) && value.length === 1 && (value[0].type === 'Text' || value[0].type === 2)) return value[0].data ?? value[0].raw ?? '';
  }
  return '';
}
function frameworkNodeKind(node, framework) {
  if (framework === 'Vue') return node.tagType === 1 || /^[A-Z]/.test(node.tag || '') || String(node.tag || '').includes('-') ? 'component' : 'element';
  return node.type === 'InlineComponent' || node.type === 'Component' || node.type === 'SvelteComponent' || node.type === 'SvelteSelf' || node.type === 'SvelteElement' ? 'component' : 'element';
}
function indexVueSvelteMoveTree(source, file, framework) {
  const parsed = parseVueSvelteDocument(source, file, framework);
  const roots = [], elements = [], ids = new Map();
  const posLine = offset => source.slice(0, offset).split('\n').length;
  function visit(node, parent = null, contexts = [], branchKey = '') {
    if (!node || typeof node !== 'object') return;
    const type = node.type;
    const isVue = framework === 'Vue' && (type === 'Element' || type === 1);
    const isSvelte = framework === 'Svelte' && ['RegularElement','InlineComponent','SvelteElement','Component','SvelteComponent','SvelteSelf'].includes(String(type));
    let nextParent = parent;
    let nextContexts = contexts;
    if (framework === 'Vue' && isVue) {
      const structural = (node.props || []).filter(p => p.type === 7 && ['if','else-if','else','for','slot'].includes(p.name)).map(p => `${p.name}:${p.exp?.content || ''}`).join('|');
      if (structural) nextContexts = [...contexts, `vue:${structural}@${node.loc?.start?.offset ?? node.start ?? 0}`];
    }
    if (framework === 'Svelte' && ['IfBlock','EachBlock','AwaitBlock','KeyBlock','SnippetBlock'].includes(String(type))) {
      nextContexts = [...contexts, `svelte:${type}:${node.start ?? ''}:${node.end ?? ''}:${branchKey}`];
    }
    if (isVue || isSvelte) {
      const start = (node.loc?.start?.offset ?? node.start ?? 0) + parsed.offset;
      const end = (node.loc?.end?.offset ?? node.end ?? start) + parsed.offset;
      const id = frameworkStaticId(node, framework);
      const item = { id, tag: String(node.tag || node.name || 'element'), start, end, line: posLine(start), framework, nodeKind: frameworkNodeKind(node, framework), parent, children: [], contexts: nextContexts, attributes: [] };
      const attrs = framework === 'Vue' ? (node.props || []) : (node.attributes || []);
      item.attributes = attrs.map(a => ({ name: typeof a.name === 'string' ? a.name : a.name?.name || '', directive: Boolean(a.directive || a.type === 7), value: a.exp?.content || '' }));
      if (id) ids.set(id, (ids.get(id) || 0) + 1);
      elements.push(item); if (parent) parent.children.push(item); else roots.push(item); nextParent = item;
    }
    for (const [key, value] of Object.entries(node)) {
      if (['parent','loc','metadata','comments'].includes(key)) continue;
      const isSvelteBranchBlock = framework === 'Svelte' && ['IfBlock','EachBlock','AwaitBlock','KeyBlock','SnippetBlock'].includes(String(type));
      const childContexts = isSvelteBranchBlock ? [...nextContexts, `branch:${key}`] : nextContexts;
      if (Array.isArray(value)) { for (const child of value) if (child && typeof child === 'object') visit(child, nextParent, childContexts, key); }
      else if (value && typeof value === 'object') visit(value, nextParent, childContexts, key);
    }
  }
  visit(framework === 'Vue' ? parsed.ast.children : parsed.ast.fragment || parsed.ast);
  return { ...parsed, roots, elements, ids };
}
function sameRenderingContext(left, right) {
  return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((part, index) => part === right[index]);
}
function renderingContextLabel(contexts = []) {
  if (!contexts.length) return 'unconditional template context';
  return contexts.map(part => String(part).replace(/^svelte:/, '').replace(/^vue:/, '')).join(' → ');
}
function conditionalMoveGuard(moving, anchor) {
  if (!moving || !anchor) return { ok: false, message: 'Both components must resolve to native compiler AST nodes.' };
  if (!sameRenderingContext(moving.contexts, anchor.contexts)) {
    return { ok: false, message: `Movement across conditional, loop, await, slot or keyed-block boundaries is unsafe (${renderingContextLabel(moving.contexts)} versus ${renderingContextLabel(anchor.contexts)}). Select a destination in the same rendering branch.` };
  }
  return { ok: true, context: renderingContextLabel(moving.contexts) };
}
function conditionalBranchMoveGuard(moving, target, framework) {
  if (!moving || !target || !Array.isArray(moving.contexts) || !Array.isArray(target.contexts)) {
    return { ok: false, message: 'Both elements must have compiler-derived conditional branch context.' };
  }
  if (sameRenderingContext(moving.contexts, target.contexts)) {
    return { ok: false, message: 'The elements are already in the same rendering branch. Use ordinary layout movement instead.' };
  }
  if (framework === 'React/JSX' || framework === 'React/TSX') {
    const a = moving.contexts, b = target.contexts;
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common++;
    if (common !== a.length - 1 || common !== b.length - 1 || !a.length) return { ok:false, message:'React moves are limited to two direct sibling arms of the same conditional expression or if/else statement.' };
    const left = String(a[common]), right = String(b[common]);
    const validPair = (left.startsWith('react:conditional:') && right.startsWith('react:conditional:')) || (left.startsWith('react:if:') && right.startsWith('react:if:'));
    const branchPair = (left.endsWith(':true') && right.endsWith(':false')) || (left.endsWith(':false') && right.endsWith(':true')) || (left.endsWith(':then') && right.endsWith(':else')) || (left.endsWith(':else') && right.endsWith(':then'));
    if (!validPair || !branchPair || left.slice(0,left.lastIndexOf(':')) !== right.slice(0,right.lastIndexOf(':'))) return { ok:false, message:'React elements must be in opposite direct arms of the same conditional construct.' };
    return { ok:true, from: renderingContextLabel(a), to: renderingContextLabel(b), block: left.startsWith('react:conditional:') ? 'React conditional expression' : 'React if/else statement' };
  }
  if (framework === 'Svelte') {
    const a = moving.contexts, b = target.contexts;
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common++;
    if (common !== a.length - 1 || common !== b.length - 1) {
      return { ok: false, message: 'Only a direct switch between sibling branches of the same Svelte block is supported. Nested or cross-block moves are refused.' };
    }
    const block = String(a[common - 1] || '');
    const from = String(a[common] || '').replace(/^branch:/, '');
    const to = String(b[common] || '').replace(/^branch:/, '');
    const match = block.match(/^svelte:(IfBlock|EachBlock|AwaitBlock):/);
    const allowed = match && ({ IfBlock: ['consequent','alternate'], EachBlock: ['body','else'], AwaitBlock: ['pending','then','catch'] }[match[1]] || []);
    if (!allowed || !allowed.includes(from) || !allowed.includes(to) || from === to) {
      return { ok: false, message: 'This Svelte block does not expose a supported pair of sibling conditional branches.' };
    }
    return { ok: true, from: renderingContextLabel(a), to: renderingContextLabel(b), block: match[1] };
  }
  if (framework === 'Vue') {
    const branchParent = node => node?.parent && String(node.parent.tag).toLowerCase() === 'template' && (node.parent.contexts || []).some(x => /^vue:(if|else-if|else):?/.test(String(x)));
    if (!branchParent(moving) || !branchParent(target)) {
      return { ok: false, message: 'Vue branch moves are limited to elements inside explicit <template v-if>, <template v-else-if> or <template v-else> branch containers. Adjacent v-if/v-else elements are not rewritten.' };
    }
    const a = moving.parent.contexts || [], b = target.parent.contexts || [];
    if (a.length !== b.length || !a.length || a.slice(0,-1).some((x,i)=>x!==b[i]) || a[a.length-1] === b[b.length-1]) {
      return { ok: false, message: 'Vue elements must be in sibling template branches of the same conditional chain.' };
    }
    const labels = [a[a.length-1], b[b.length-1]].map(String);
    if (!labels.every(x => /^vue:(if|else-if|else):?/.test(x))) return { ok: false, message: 'Vue branch relationship could not be confirmed from compiler metadata.' };
    return { ok: true, from: renderingContextLabel(a), to: renderingContextLabel(b), block: 'Vue template conditional chain' };
  }
  return { ok: false, message: 'Approved conditional branch movement is currently limited to compiler-backed Vue and Svelte templates.' };
}

function frameworkSubtreeFingerprint(source, node) {
  if (!node || !Number.isInteger(node.start) || !Number.isInteger(node.end) || node.end <= node.start) return null;
  // The exact source slice is deliberately used: it preserves expressions, directives,
  // event handlers, slots, nested blocks and formatting without attempting to rewrite them.
  return source.slice(node.start, node.end);
}
function reorderVueSvelteElements(source, draggedId, targetId, after = false, file = '') {
  const framework = /\.vue$/i.test(file) ? 'Vue' : /\.svelte$/i.test(file) ? 'Svelte' : '';
  if (!framework) return { ok: false, message: 'A .vue or .svelte filename is required for compiler-aware movement.' };
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok: false, message: `${framework} source must be text under 2 MB.` };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(draggedId || '')) || !/^[A-Za-z][\w:.-]{0,127}$/.test(String(targetId || '')) || draggedId === targetId) return { ok: false, message: 'Both selected components require distinct, valid literal id attributes.' };
  let before;
  try { before = indexVueSvelteMoveTree(source, file, framework); }
  catch (error) { return { ok: false, message: `${framework} compiler validation failed on the original source: ${error.message}. No changes were made.` }; }
  const dragged = before.elements.filter(n => n.id === draggedId), target = before.elements.filter(n => n.id === targetId);
  if (dragged.length !== 1 || target.length !== 1) return { ok: false, message: 'Both selected components must have unique static literal IDs in the native compiler AST.' };
  const moving = dragged[0], anchor = target[0];
  if (moving.start < 0 || moving.end <= moving.start || anchor.start < 0 || anchor.end <= anchor.start) return { ok: false, message: 'Compiler source ranges are incomplete; movement was refused.' };
  // Conditional/loop boundaries change runtime meaning. Moves are allowed inside one
  // identical branch/iteration context, but never between different branches.
  const contextCheck = conditionalMoveGuard(moving, anchor);
  if (!contextCheck.ok) return contextCheck;
  const originalSubtree = frameworkSubtreeFingerprint(source, moving);
  if (!originalSubtree) return { ok: false, message: 'The compiler did not provide a complete source range for the selected component.' };
  for (let p = anchor; p; p = p.parent) if (p === moving) return { ok: false, message: 'Cannot move a component into itself or one of its descendants.' };
  const snippet = source.slice(moving.start, moving.end);
  let insertion = after ? anchor.end : anchor.start;
  let content = source.slice(0, moving.start) + source.slice(moving.end);
  if (moving.start < insertion) insertion -= moving.end - moving.start;
  content = content.slice(0, insertion) + snippet + content.slice(insertion);
  if (content === source) return { ok: false, message: 'The component is already in that position.' };
  let next;
  try { next = indexVueSvelteMoveTree(content, file, framework); }
  catch (error) { return { ok: false, message: `The proposed ${framework} move failed compiler validation: ${error.message}. Original source was left unchanged.` }; }
  const movedAfter = next.elements.filter(n => n.id === draggedId), targetAfter = next.elements.filter(n => n.id === targetId);
  if (movedAfter.length !== 1 || targetAfter.length !== 1 || movedAfter[0].parent !== targetAfter[0].parent) return { ok: false, message: 'The compiler AST did not confirm the requested destination parent. Original source was left unchanged.' };
  const afterContext = conditionalMoveGuard(movedAfter[0], targetAfter[0]);
  if (!afterContext.ok || !sameRenderingContext(moving.contexts, movedAfter[0].contexts)) return { ok: false, message: 'The move changed the component rendering context. Original source was left unchanged.' };
  if (frameworkSubtreeFingerprint(content, movedAfter[0]) !== originalSubtree) return { ok: false, message: 'The selected component subtree, directives or dynamic expressions changed during movement. Original source was left unchanged.' };
  return { ok: true, content, message: `${framework} component move passed native compiler validation inside ${contextCheck.context}. The complete source subtree, directives and dynamic properties were preserved.`, parser: next.parser, renderingContext: contextCheck.context };
}

function previewConditionalBranchMove(source, draggedId, targetId, after = false, file = '') {
  if (/\.(tsx|jsx)$/i.test(file)) return previewReactConditionalBranchMove(source, draggedId, targetId, after, file);
  const framework = /\.vue$/i.test(file) ? 'Vue' : /\.svelte$/i.test(file) ? 'Svelte' : '';
  if (!framework) return { ok: false, message: 'Conditional branch preview currently supports compiler-backed .vue and .svelte files only.' };
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok: false, message: `${framework} source must be text under 2 MB.` };
  if (!/^[A-Za-z][\w:.-]{0,127}$/.test(String(draggedId || '')) || !/^[A-Za-z][\w:.-]{0,127}$/.test(String(targetId || '')) || draggedId === targetId) return { ok: false, message: 'Both elements require distinct, valid literal IDs.' };
  let before;
  try { before = indexVueSvelteMoveTree(source, file, framework); }
  catch (error) { return { ok: false, message: `${framework} compiler validation failed: ${error.message}. No changes were made.` }; }
  const movingMatches = before.elements.filter(n => n.id === draggedId), targetMatches = before.elements.filter(n => n.id === targetId);
  if (movingMatches.length !== 1 || targetMatches.length !== 1) return { ok: false, message: 'Both IDs must resolve to exactly one native compiler AST element in this file.' };
  const moving = movingMatches[0], target = targetMatches[0];
  if (moving.start < 0 || moving.end <= moving.start || target.start < 0 || target.end <= target.start) return { ok: false, message: 'Compiler source ranges are incomplete; no preview can be generated.' };
  for (let p = target; p; p = p.parent) if (p === moving) return { ok: false, message: 'Cannot move a component into itself or one of its descendants.' };
  const guard = conditionalBranchMoveGuard(moving, target, framework);
  if (!guard.ok) return guard;
  const snippet = source.slice(moving.start, moving.end);
  let insertion = after ? target.end : target.start;
  let content = source.slice(0, moving.start) + source.slice(moving.end);
  if (moving.start < insertion) insertion -= moving.end - moving.start;
  content = content.slice(0, insertion) + snippet + content.slice(insertion);
  if (content === source) return { ok: false, message: 'The component is already at that position.' };
  let next;
  try { next = indexVueSvelteMoveTree(content, file, framework); }
  catch (error) { return { ok: false, message: `Proposed branch move failed ${framework} compiler validation: ${error.message}. Original source remains unchanged.` }; }
  const movedAfter = next.elements.filter(n => n.id === draggedId), targetAfter = next.elements.filter(n => n.id === targetId);
  if (movedAfter.length !== 1 || targetAfter.length !== 1 || movedAfter[0].parent !== targetAfter[0].parent) return { ok: false, message: 'Compiler AST did not confirm that the moved element joined the destination parent. Original source remains unchanged.' };
  if (!sameRenderingContext(movedAfter[0].contexts, targetAfter[0].contexts)) return { ok: false, message: 'Compiler AST did not confirm that the moved element is now in the destination branch. Original source remains unchanged.' };
  if (frameworkSubtreeFingerprint(content, movedAfter[0]) !== snippet) return { ok: false, message: 'The moved subtree, directives or dynamic properties changed. Original source remains unchanged.' };
  const around = (text, node) => text.slice(Math.max(0, node.start - 100), Math.min(text.length, node.end + 100));
  return {
    ok: true, framework, parser: next.parser, content,
    fromContext: guard.from, toContext: guard.to, block: guard.block,
    movedSource: snippet,
    beforePreview: around(source, moving), afterPreview: around(content, movedAfter[0]),
    warning: 'This changes when the component renders. It will no longer belong to its original branch and will render under the destination branch conditions.',
    message: `${framework} compiler validated the proposed branch change. No file has been written; explicit approval is required.`
  };
}

function previewReactConditionalBranchMove(source, draggedId, targetId, after = false, file = '') {
  const framework = /\.tsx$/i.test(file) ? 'React/TSX' : /\.jsx$/i.test(file) ? 'React/JSX' : '';
  if (!framework) return { ok:false, message:'React conditional branch editing requires a .jsx or .tsx source file.' };
  const before = indexJsxWithTypeScriptAst(source, file);
  if (!before.ok || before.diagnostics?.length) return { ok:false, message:'The original React source has compiler parse errors; no edit is permitted.' };
  const movingMatches = before.elements.filter(n => n.id === draggedId), targetMatches = before.elements.filter(n => n.id === targetId);
  if (movingMatches.length !== 1 || targetMatches.length !== 1) return { ok:false, message:'Both React elements need unique static literal IDs in this source file.' };
  const moving = movingMatches[0], target = targetMatches[0];
  if (moving.start < 0 || moving.end <= moving.start || target.start < 0 || target.end <= target.start) return { ok:false, message:'TypeScript AST source ranges are incomplete.' };
  const guard = conditionalBranchMoveGuard(moving, target, framework);
  if (!guard.ok) return guard;
  if (!moving.branchRoot || !target.branchRoot || moving.start !== moving.branchRoot.start || moving.end !== moving.branchRoot.end || target.start !== target.branchRoot.start || target.end !== target.branchRoot.end) return {ok:false,message:'React conditional moves currently require each selected element to be the direct JSX root of its branch. Nested JSX and multi-node branch rewrites are refused.'};
  const snippet = source.slice(moving.start, moving.end);
  const targetSnippet = source.slice(target.start, target.end);
  const wrappedTarget = after ? `<>${targetSnippet}${snippet}</>` : `<>${snippet}${targetSnippet}</>`;
  const edits = [{start:moving.start,end:moving.end,text:'null'},{start:target.start,end:target.end,text:wrappedTarget}].sort((a,b)=>b.start-a.start);
  let content = source;
  for (const edit of edits) content = content.slice(0,edit.start) + edit.text + content.slice(edit.end);
  if (content === source) return {ok:false,message:'The selected element is already in that position.'};
  const next = indexJsxWithTypeScriptAst(content,file);
  if (!next.ok || next.diagnostics?.length) return {ok:false,message:'The proposed React branch move did not pass TypeScript JSX parsing. Original source remains unchanged.'};
  const movedAfter = next.elements.filter(n=>n.id===draggedId), targetAfter = next.elements.filter(n=>n.id===targetId);
  if (movedAfter.length!==1 || targetAfter.length!==1 || !sameRenderingContext(movedAfter[0].contexts,targetAfter[0].contexts)) return {ok:false,message:'The React AST did not confirm the moved element joined the destination branch.'};
  if (content.slice(movedAfter[0].start,movedAfter[0].end)!==snippet) return {ok:false,message:'The moved React subtree changed unexpectedly; no edit is permitted.'};
  const around=(text,node)=>text.slice(Math.max(0,node.start-120),Math.min(text.length,node.end+120));
  return {ok:true,framework,parser:'TypeScript compiler AST',content,fromContext:guard.from,toContext:guard.to,block:guard.block,movedSource:snippet,beforePreview:around(source,moving),afterPreview:around(content,movedAfter[0]),warning:'This changes which React conditional arm renders the component. Review state, props, effects and accessibility behaviour before approval.',message:'TypeScript AST validated the React conditional branch move. No file has been written; explicit approval is required.'};
}

function indexFrameworkElements(source, file = '') {
  if (/\.(tsx|jsx)$/i.test(file)) return indexJsxWithTypeScriptAst(source, file);
  if (/\.vue$/i.test(file)) return indexVueSvelteWithCompiler(source,file,'Vue');
  if (/\.svelte$/i.test(file)) return indexVueSvelteWithCompiler(source,file,'Svelte');
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > 2 * 1024 * 1024) return { ok:false, message:'Source must be text under 2 MB.', elements:[] };
  const framework = /\.vue$/i.test(file) ? 'Vue' : /\.svelte$/i.test(file) ? 'Svelte' : /\.tsx$/i.test(file) ? 'React/TSX' : /\.jsx$/i.test(file) ? 'React/JSX' : /\.html?$/i.test(file) ? 'HTML' : 'JavaScript/TypeScript';
  const declarations=[];
  const declarationRe=/(?:export\s+)?(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*\(|(?:export\s+)?(?:const|let|var)\s+([A-Z][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
  let dm; while((dm=declarationRe.exec(source))) declarations.push({name:dm[1]||dm[2],at:dm.index});
  if (framework==='Vue' || framework==='Svelte') declarations.unshift({name:file.split(/[\\/]/).pop().replace(/\.(vue|svelte)$/i,''),at:0});
  const elements=[]; let i=0;
  while(i<source.length && elements.length<1500){
    if(source.startsWith('<!--',i)){const e=source.indexOf('-->',i+4);i=e<0?source.length:e+3;continue;}
    if(source.startsWith('/*',i)){const e=source.indexOf('*/',i+2);i=e<0?source.length:e+2;continue;}
    if(source.startsWith('//',i)){const e=source.indexOf('\n',i+2);i=e<0?source.length:e+1;continue;}
    if(source[i]==='"'||source[i]==="'"||source[i]==='`'){const q=source[i++];let esc=false;while(i<source.length){const c=source[i++];if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)break;}continue;}
    if(source[i]!=='<' || !/[A-Za-z]/.test(source[i+1]||'')){i++;continue;}
    const start=i; let j=i+1, quote='', braces=0, escaped=false;
    const nameMatch=source.slice(j).match(/^([A-Za-z][A-Za-z0-9_.:-]*)/); if(!nameMatch){i++;continue;} const tag=nameMatch[1]; j+=tag.length;
    for(;j<source.length;j++){const c=source[j];if(quote){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c===quote)quote='';continue;}if(c==='"'||c==="'"){quote=c;continue;}if(c==='{'){braces++;continue;}if(c==='}'&&braces){braces--;continue;}if(c==='>'&&braces===0){j++;break;}}
    if(j>source.length || source[j-1]!=='>'){i=start+1;continue;}
    const raw=source.slice(start,j); const idMatch=raw.match(/(?:^|\s)id\s*=\s*(["'])(.*?)\1(?=\s|\/?>)/s);
    const line=source.slice(0,start).split('\n').length;
    const owner=[...declarations].reverse().find(x=>x.at<=start)?.name || (framework==='Vue'||framework==='Svelte'?declarations[0]?.name:null);
    elements.push({tag,id:idMatch?.[2]||'',line,start,end:j,component:owner||null,framework,sourceMapping:idMatch?'exact-literal-id':'tag-only-candidate',editable:Boolean(idMatch)});
    i=j;
  }
  const seen=new Map(); for(const e of elements)if(e.id)seen.set(e.id,(seen.get(e.id)||0)+1);
  for(const e of elements)if(e.id&&seen.get(e.id)>1){e.editable=false;e.sourceMapping='duplicate-id-blocked';}
  const markupTree = buildConservativeMarkupTree(source, file);
  const parser = 'conservative-markup-scanner';
  return {ok:true,framework,parser,elements,tree:markupTree.tree,diagnostics:markupTree.malformed?[{line:1,message:'Markup nesting is malformed or incomplete; nested tree is withheld.'}]:[],note:markupTree.malformed?'Markup nesting could not be established safely; flat source candidates remain available.':'Nested markup tree built with a conservative scanner, not a Vue/Svelte/HTML compiler AST.',summary:{total:elements.length,withLiteralId:elements.filter(e=>e.id).length,editable:elements.filter(e=>e.editable).length,duplicates:[...seen].filter(([,n])=>n>1).map(([id])=>id)}};
}

module.exports = { sameRenderingContext, renderingContextLabel, conditionalMoveGuard, conditionalBranchMoveGuard, previewReactConditionalBranchMove, previewConditionalBranchMove, frameworkSubtreeFingerprint, indexFrameworkElements, indexJsxWithTypeScriptAst, indexVueSvelteWithCompiler, indexVueSvelteMoveTree, reorderVueSvelteElements, buildConservativeMarkupTree, validateStylesheet, validateSourceTextEdit, replaceUniqueSourceText, reorderHtmlSiblingElements, reorderJsxSiblingElements, updateUniqueElementAttribute, updateDynamicElementAttribute };
