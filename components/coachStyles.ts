export const coachStyles = `
dialog.br-coach{position:fixed;inset:0;margin:0;padding:0;border:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#eff4f8;color:#142f46;font:15px/1.35 system-ui,sans-serif;overscroll-behavior:contain}
.br-coach[open]{display:flex;flex-direction:column}
.br-coach *{box-sizing:border-box}
.br-coach button,.br-coach select{font:inherit;color:inherit;cursor:pointer;border-radius:7px;background:white;border:1px solid #cbd8e1;padding:8px 12px}
.br-coach button{font-size:14px;font-weight:650;white-space:nowrap}
.br-coach button:hover{border-color:#007168}
.br-coach :focus-visible{outline:3px solid #e98a31;outline-offset:1px}
.br-coach button:disabled{opacity:.52;cursor:default}
.br-coach .bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 18px;background:white;border-bottom:1px solid #d4dfe8}
.br-coach .top{background:#102f48;color:white}
.br-coach .top button{background:#234a65;border-color:#52738a}
.br-coach h2{font-size:21px;margin:0}
.br-coach .locale{font-size:12px;vertical-align:middle;letter-spacing:1px;padding:2px 5px;border:1px solid #6b879e;color:#e4f2fc;border-radius:4px}
.br-coach small{display:block;font-size:13px;color:#526a7b}
.br-coach .top small{color:#c6dce9}
.br-coach .end{margin-left:auto}
.br-coach .days{display:flex;gap:6px;overflow:auto;max-width:100%}
.br-coach button[aria-pressed=true],.br-coach button.save{background:#006a64;color:white;border-color:#006a64}
.br-coach .body{display:flex;min-height:0;flex:1}
.br-coach .scroll{overflow:auto;flex:1;overscroll-behavior:contain}
.br-coach .matrix{display:grid;gap:7px;padding:0 12px 16px;align-items:stretch}
.br-coach .heading,.br-coach .hour{position:sticky;background:#e1ebf2;padding:10px 5px;text-align:center;font-weight:700;border-radius:6px;z-index:2}
.br-coach .heading{top:0;box-shadow:0 -8px #eff4f8}
.br-coach .hour{left:0;z-index:1}
.br-coach .heading:first-child{left:0;z-index:3}
.br-coach .slot{min-width:0;display:grid;gap:5px;align-content:start}
.br-coach article{border:1px solid #d2dfe8;border-radius:9px;background:white;padding:9px;min-width:0}
.br-coach article:focus-within{border-color:#007168;box-shadow:0 0 0 1px #007168}
.br-coach .game{display:flex;gap:6px;align-items:center;font-size:14px}
.br-coach .game span{font-size:12px;color:#506477}
.br-coach .game b{padding:2px 5px;border-radius:4px;color:#155583;background:#e5f1ff}
.br-coach .game b.w{color:#693698;background:#f1eaff}
.br-coach .teams{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;margin:4px 0}
.br-coach label{display:flex;align-items:center;gap:6px;color:#506477;font-size:13px;font-weight:650;margin-top:5px}
.br-coach select{min-width:0;flex:1;padding:5px 3px;font-size:14px;font-weight:500;color:#153349}
.br-coach select.blank{background:#fff8dc;border-color:#ead69a}
.br-coach .warning{color:#94450e;margin-top:4px}
.br-coach .bad{color:#ab202b}
.br-coach aside{width:248px;overflow:auto;background:white;border-left:1px solid #d4dfe8;padding:10px}
.br-coach table{width:100%;border-collapse:collapse;font-size:14px;text-align:center;font-variant-numeric:tabular-nums}
.br-coach th,.br-coach td{padding:7px 3px;border-bottom:1px solid #e4edf2}
.br-coach th{position:sticky;top:0;background:#f0f5f9}
.br-coach tr>*:first-child{text-align:left;overflow-wrap:anywhere}
.br-coach .foot{border-top:1px solid #d4dfe8}
.br-coach .mobile{display:none}
@media(max-width:780px){
.br-coach .bar{padding:9px;gap:6px}
.br-coach .top h2{font-size:17px}
.br-coach .top>div{flex:1;min-width:0}
.br-coach button{padding:9px;font-size:14px}
.br-coach .matrix{display:block;padding:0 9px 9px}
.br-coach .heading,.br-coach .slot:empty,.br-coach .desktop{display:none}
.br-coach .mobile{display:inline}
.br-coach .hour{top:0;text-align:left;padding:6px 10px}
.br-coach article{margin:4px 0}
.br-coach select{font-size:16px;min-height:42px}
.br-coach aside{width:100%;border:none}
.br-coach .with-roster .scroll{display:none}
.br-coach .foot small{width:100%}
.br-coach .days{width:100%}
.br-coach .foot{padding-bottom:max(10px,env(safe-area-inset-bottom))}
}
`;
