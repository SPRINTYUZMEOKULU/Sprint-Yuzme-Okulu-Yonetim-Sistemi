import { createElement, type ReactNode } from "react";

const tags = { "*": "strong", "_": "em", "~": "s", "**": "strong", "__": "strong", "~~": "s" } as const;
type Marker = keyof typeof tags;
type Frame = { marker: Marker | ""; parts: ReactNode[]; offset: number };

// Only paired emphasis markers become elements. The original text stays intact for delivery.
function renderLine(line: string): ReactNode[] {
  const root: Frame = { marker: "", parts: [], offset: 0 };
  const stack = [root];
  const tokens = /(?:https?:\/\/|www\.)[^\s*]+|\*\*|__|~~|[*_~]/gi;
  let cursor = 0;
  for (const match of line.matchAll(tokens)) {
    const token = match[0];
    const i = match.index!;
    if (token.length > 2) continue;
    const before = line[i-1] || "";
    const after = line[i+token.length] || "";
    const current = stack[stack.length-1];
    const close = current.marker === token && /\S/.test(before) && !/[\p{L}\p{N}]/u.test(after);
    const open = /\S/.test(after) && !/[\p{L}\p{N}]/u.test(before) && !stack.some(f=>f.marker===token);
    if (!open && !close) continue;
    current.parts.push(line.slice(cursor,i));
    cursor = i+token.length;
    if (close) {
      stack.pop();
      const tag = tags[token as Marker];
      const style = tag==="strong" ? {fontWeight:750} : tag==="em" ? {fontStyle:"italic"} : undefined;
      stack[stack.length-1].parts.push(createElement(tag,{key:current.offset,style},current.parts));
    } else {
      stack.push({marker:token as Marker,parts:[],offset:i});
    }
  }
  stack[stack.length-1].parts.push(line.slice(cursor));
  while (stack.length>1) {
    const frame = stack.pop()!;
    stack[stack.length-1].parts.push(frame.marker,frame.parts);
  }
  return root.parts;
}

export default function MessageText({text}:{text?:string|null}) {
  const lines=(text??"").split(/\r\n?|\n/);
  return <span style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",minWidth:0}}>{lines.map((line,i)=>
    <span key={i}>{i>0?"\n":""}{renderLine(line)}</span>
  )}</span>;
}
