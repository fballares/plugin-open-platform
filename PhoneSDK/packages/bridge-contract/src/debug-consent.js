import {normalizePermissions,authorize} from './permission-policy.js';
// Host-owned debug consent; no consent inferred from a plugin manifest.
export async function requestDebugApprovals(permissions) {
  const declarations = normalizePermissions(permissions);
  return new Promise(resolve=>{
    const dialog = document.createElement('dialog');
    const heading = document.createElement('h2'); heading.textContent='Plugin permissions (debug)';
    const notice = document.createElement('p');
    notice.textContent='For development only: location returns fixed simulated coordinates, and glasses recording is not supported. The network and H5 autoplay grants are only recorded; they do not prove native WebView isolation. Do not load untrusted plugins.';
    dialog.append(heading,notice);
    const boxes=[];
    for (const p of declarations) {
      const row=document.createElement('label'); row.style.display='block';
      const box=document.createElement('input'); box.type='checkbox'; box.checked=false;
      const description=p.name+' / '+(p.required?'required':'optional')+(p.scope?' '+JSON.stringify(p.scope):'');
      row.append(box,document.createTextNode(description)); dialog.append(row); boxes.push([p,box]);
    }
    const error=document.createElement('p'); dialog.append(error);
    const start=document.createElement('button'); start.textContent='Start with selected permissions';
    const cancel=document.createElement('button'); cancel.textContent='Cancel';
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};
    start.onclick=()=>{
      const approvals=Object.fromEntries(boxes.filter(([,box])=>box.checked).map(([p])=>[p.name,p.scope??null]));
      try {authorize('runtime.ready',{},declarations,approvals);finish(approvals);}
      catch(e){error.textContent='Cannot start until every required permission is approved.';}
    };
    cancel.onclick=()=>finish(null);
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
    dialog.append(start,cancel);document.body.append(dialog);dialog.showModal();
  });
}
