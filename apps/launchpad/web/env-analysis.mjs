import {parse} from '@babel/parser';
import {parser as python} from '@lezer/python';

const valid=/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/;
const member=n=>n?.type==='MemberExpression'||n?.type==='OptionalMemberExpression';
const prop=n=>n?.computed?n.property?.value:n?.property?.name;
const literal=n=>n&&['StringLiteral','NumericLiteral','BooleanLiteral'].includes(n.type);
const method=n=>n?.type==='CallExpression'&&member(n.callee)?prop(n.callee):null;
const object=n=>n?.callee?.object;
function origin(n){
  if(!member(n)||prop(n)!=='env')return;
  if(n.object?.name==='process')return 'Node';
  if(n.object?.type==='MetaProperty'&&n.object.meta?.name==='import')return 'Vite';
}

// A schema is relevant only when the application passes process.env to it.
function validation(schema,emit){
  const library=object(schema)?.name;
  if(method(schema)!=='object'||!['z','zod','Joi','joi'].includes(library))return;
  const joi=/^joi$/i.test(library);
  for(const item of schema.arguments[0]?.properties||[]){
    if(item.type!=='ObjectProperty'||item.computed)continue;
    const name=item.key.name??item.key.value;
    let node=item.value,kind='review';
    while(method(node)){
      const fn=method(node);
      if(fn==='default'&&literal(node.arguments[0])){kind='default';break}
      if(['optional','nullish','notRequired'].includes(fn)){kind='optional';break}
      if(fn==='required'||(!joi&&['string','number','boolean','enum','array','object','literal'].includes(fn))){
        kind='required';break;
      }
      node=object(node);
    }
    emit(name,kind,joi?'Joi':'Zod');
  }
}

function javascript(path,source,emit){
  const ast=parse(source,{sourceType:'unambiguous',plugins:['typescript','decorators-legacy',
    ...(/\.[cm]?ts$/i.test(path)?[]:['jsx'])],attachComment:false});
  const schemas=new Map(),used=[];
  function visit(n,parent,grand){
    if(!n?.type)return;
    if(n.type==='VariableDeclarator'&&n.id.type==='Identifier'&&method(n.init)==='object')
      schemas.set(n.id.name,schemas.has(n.id.name)?null:n.init);
    if(['parse','safeParse','parseAsync','validate','validateAsync'].includes(method(n))&&origin(n.arguments[0])==='Node')
      used.push(object(n));
    const basis=origin(n);
    if(basis&&member(parent)&&parent.object===n){
      const name=prop(parent);
      let kind='review';
      if(grand?.type==='LogicalExpression'&&grand.left===parent&&['||','??'].includes(grand.operator)&&literal(grand.right))
        kind='default';
      emit(name,kind,basis);
    }
    if(basis&&parent?.type==='VariableDeclarator'&&parent.init===n&&parent.id.type==='ObjectPattern'){
      for(const p of parent.id.properties){
        if(p.type!=='ObjectProperty'||p.computed)continue;
        emit(p.key.name??p.key.value,p.value.type==='AssignmentPattern'&&literal(p.value.right)?'default':'review',basis);
      }
    }
    if(n.type==='IfStatement'&&n.test?.operator==='!'&&origin(n.test.argument?.object)&&
      (n.consequent.type==='ThrowStatement'||n.consequent.body?.[0]?.type==='ThrowStatement'))
      emit(prop(n.test.argument),'required','Guard');
    for(const [key,v] of Object.entries(n)){
      if(['loc','extra','comments','errors'].includes(key))continue;
      if(Array.isArray(v)){for(const c of v)if(c?.type)visit(c,n,parent)}
      else if(v?.type)visit(v,n,parent);
    }
  }
  visit(ast.program);
  for(const schema of new Set(used.map(n=>n?.type==='Identifier'?schemas.get(n.name):n)))validation(schema,emit);
}

function py(source,emit){
  const tree=python.parse(source);
  const text=n=>source.slice(n.from,n.to);
  tree.iterate({enter(ref){
    if(!['MemberExpression','CallExpression'].includes(ref.name))return;
    const n=ref.node,callee=n.firstChild,args=n.lastChild;
    if(!callee||!args||callee.to-callee.from>48)return;
    const access=text(callee).replace(/\s/g,'');
    const direct=access==='os.environ'&&args.name==='Subscript';
    if(!direct&&!(['os.getenv','os.environ.get'].includes(access)&&args.name==='ArgList'))return;
    const key=args.firstChild?.nextSibling;
    if(key?.name!=='String')return;
    const name=text(key).match(/^(?:'(\w+)'|"(\w+)")$/);
    if(!name)return;
    const fallback=key.nextSibling?.nextSibling;
    const otherwise=n.nextSibling?.name==='or'&&n.nextSibling.nextSibling;
    const hasDefault=[fallback,otherwise].some(v=>v&&['String','Number','Boolean'].includes(v.name));
    emit(name[1]||name[2],direct?'required':hasDefault?'default':'review','Python');
  }});
}

// Literal reads in other supported runtimes are hints. Skip quoted text and comments.
function other(path,source,emit){
  const php=path.endsWith('.php');
  const tokens=source.match(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*|"""[\s\S]*?(?:"""|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)|\x60[^\x60]*(?:\x60|$)|[\w$]+|[^\s]/g)||[];
  const [prefix,call,via]=php?['','getenv','PHP']:path.endsWith('.go')?['os','Getenv','Go']:
    path.endsWith('.cs')?['Environment','GetEnvironmentVariable','.NET']:['System','getenv','Java'];
  for(let i=0;i<tokens.length;i++){
    const token=tokens[i];
    const sub=php&&['$_ENV','$_SERVER'].includes(token);
    if(!sub&&!(php&&token==='env')&&!(token===call&&(!prefix||(tokens[i-1]==='.'&&tokens[i-2]===prefix))))continue;
    if(tokens[i+1]!== (sub?'[':'('))continue;
    const key=tokens[i+2]?.match(/^(?:"(\w+)"|'(\w+)'|\x60(\w+)\x60)$/);
    if(!key||![sub?']':')',','].includes(tokens[i+3]))continue;
    const fallback=php&&token==='env'&&tokens[i+3]===','&&/^(?:["']|true$|false$|\d+$)/.test(tokens[i+4]||'');
    emit(key[1]||key[2]||key[3],fallback?'default':'review',via);
  }
}

export function analyzer(){
  const found=new Map();
  let scanned=0,skipped=0;
  function emit(name,kind,via){
    if(typeof name!=='string'||!valid.test(name))return;
    const old=found.get(name);
    if(!old&&found.size>=1000){skipped++;return}
    const build=via==='Vite'||/^(NEXT_PUBLIC_|VITE_|REACT_APP_)/.test(name);
    if(!old){found.set(name,{name,kind,via,build});return}
    old.build||=build;
    if(kind==='review'||old.kind===kind||old.conflict)return;
    if(old.kind==='review'){old.kind=kind;old.via=via}
    else if(old.kind==='required'||kind==='required'){
      old.kind='review';old.via='Mixed usage';old.conflict=true;
    }
  }
  function scan(path,source){
    try{
      if(path.endsWith('.py')){
        if(source.includes('environ')||source.includes('getenv'))py(source,emit);
      }else if(/\.(php|go|java|cs)$/.test(path))other(path,source,emit);
      else if(source.includes('env'))javascript(path,source,emit);
      scanned++;
    }catch{skipped++}
  }
  return {scan,report:()=>({keys:[...found.values()],scanned,partial:skipped>0})};
}
