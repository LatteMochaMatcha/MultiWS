/** 面板收起时不建树。只在层级、选中项或折叠状态改变时重画。 */
interface NodeInfo {
  name: string;
  parent?: string;
  draggable: boolean;
}

export function partTree(
  root: HTMLElement,
  label: (name: string) => string,
  pick: (name: string, add: boolean) => void,
  move: (name: string, target: string) => void,
) {
  const folded = new Set<string>();
  let last = '';
  let dragged = '';
  let target: HTMLElement | null = null;
  function highlight(button: HTMLElement | null) {
    target?.classList.remove('dropTarget');
    target = button;
    target?.classList.add('dropTarget');
  }
  return function draw(parts: NodeInfo[], picks: readonly string[]) {
    const key = JSON.stringify([parts, picks, [...folded]]);
    if (last === key) return;
    last = key;
    dragged = '';
    highlight(null);
    const names = new Set(parts.map((p) => p.name));
    const children = new Map<string, NodeInfo[]>();
    for (const part of parts) {
      const parent = part.parent && names.has(part.parent) ? part.parent : '';
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(part);
    }
    const rows: HTMLElement[] = [];
    function visit(parent: string, depth: number) {
      for (const { name, draggable } of children.get(parent) ?? []) {
        const row = document.createElement('div');
        row.className = 'treeRow';
        row.style.paddingLeft = depth * 14 + 'px';
        const open = !folded.has(name);
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.part = name;
        button.textContent = label(name);
        button.title = name;
        button.setAttribute('aria-pressed', String(picks.includes(name)));
        button.addEventListener('click', (e) => pick(name, e.ctrlKey || e.metaKey || e.shiftKey));
        if (children.has(name)) {
          const fold = document.createElement('button');
          fold.type = 'button';
          fold.className = 'treeFold';
          fold.textContent = open ? '▾' : '▸';
          fold.setAttribute('aria-expanded', String(open));
          fold.setAttribute('aria-label', label(name));
          fold.addEventListener('click', () => {
            if (open) folded.add(name);
            else folded.delete(name);
            draw(parts, picks);
          });
          row.append(fold);
        } else button.style.marginLeft = '26px';
        button.draggable = draggable;
        button.addEventListener('dragstart', (e) => {
          if (!draggable || !e.dataTransfer) return;
          dragged = name;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-oc-part', name);
        });
        button.addEventListener('dragover', (e) => {
          if (!dragged || dragged === name) return;
          e.preventDefault();
          highlight(button);
        });
        button.addEventListener('dragleave', () => highlight(null));
        button.addEventListener('dragend', () => {
          dragged = '';
          highlight(null);
        });
        button.addEventListener('drop', (e) => {
          if (!dragged || dragged === name) return;
          e.preventDefault();
          e.stopPropagation();
          const source = dragged;
          dragged = '';
          highlight(null);
          move(source, name);
        });
        row.append(button);
        rows.push(row);
        if (open) visit(name, depth + 1);
      }
    }
    visit('', 0);
    root.replaceChildren(...rows);
  };
}
