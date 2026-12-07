// Browser-side check for rendered text on flat backgrounds. Image/gradient text
// requires visual inspection and is deliberately excluded from this calculation.
function auditTextContrast() {
  const rgba = value => {
    const parts = value.match(/[\d.]+/g)?.map(Number) || [0,0,0];
    return [parts[0],parts[1],parts[2],parts[3] ?? 1];
  };
  const blend = (top,bottom) => top.slice(0,3).map((value,index)=>value*top[3]+bottom[index]*(1-top[3]));
  const luminance = rgb => rgb.map(value=>value/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
  const failures = [];
  let checked = 0;
  for (const element of document.body.querySelectorAll('*')) {
    if (!Array.from(element.childNodes).some(node=>node.nodeType===3&&node.textContent.trim())) continue;
    if (element.closest('script, style, [aria-hidden="true"], [disabled], .gm-style, .sr-only, [hidden]')) continue;
    const rect=element.getBoundingClientRect();
    const style=getComputedStyle(element);
    if (rect.width<2 || rect.height<2 || style.visibility==='hidden' || Number(style.opacity)===0) continue;
    const ancestors=[];
    let parent=element, gradient=false;
    while(parent){ancestors.unshift(parent);parent=parent.parentElement;}
    let background=[255,255,255];
    for(const ancestor of ancestors){
      const parentStyle=getComputedStyle(ancestor);
      if(parentStyle.backgroundImage!=='none')gradient=true;
      background=blend(rgba(parentStyle.backgroundColor),background);
    }
    if(gradient)continue;
    const foreground=blend(rgba(style.color),background);
    const values=[luminance(foreground),luminance(background)].sort((a,b)=>a-b);
    const ratio=(values[1]+.05)/(values[0]+.05);
    const size=parseFloat(style.fontSize), weight=parseInt(style.fontWeight,10);
    const required=size>=24||(size>=18.66&&weight>=700)?3:4.5;
    checked++;
    if(ratio+.01<required)failures.push({text:element.textContent.trim().slice(0,70),ratio:Number(ratio.toFixed(2)),required,color:style.color,background:background.map(Math.round),selector:element.className});
  }
  return {checked,failures};
}
module.exports = {auditTextContrast};
