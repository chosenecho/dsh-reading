// Only the current PDF location enters the model context.
export function readingContext(view) {
 if(!view?.visible||typeof view.path!=='string'||!view.path||!Number.isInteger(view.page)||view.page<1)return '';
 return 'Current PDF at user message: '+JSON.stringify({path:view.path,page:view.page});
}
