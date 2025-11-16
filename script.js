/* ---------- UI helpers ---------- */
const display = document.getElementById('display');
const smallDisplay = document.getElementById('smallDisplay');
const historyEl = document.getElementById('history');
const memDisplay = document.getElementById('memDisplay');

let memoryValue = 0;

/* ---------- Input helpers ---------- */
function press(s){
  // Prevent multiple leading zeros or dots handled at parse stage
  display.value = (display.value === '0') ? String(s) : display.value + s;
}
function pressFunc(name){
  if(name === 'pi'){ press(String(Math.PI)); }
  else if(name === 'e'){ press(String(Math.E)); }
  else if(name === 'sqrt'){ press('sqrt('); }
  else if(name === 'ln'){ press('ln('); }
  else if(name === 'log10'){ press('log('); }
  else { press(name + '('); }
}
function clearAll(){ display.value = ''; smallDisplay.textContent = ''; }
function clearOne(){ display.value = display.value.slice(0,-1); }
function toggleSign(){
  let v = display.value;
  if(!v) return;
  // if last token is number, toggle its sign
  // simple approach: if whole expression is a single number
  if(/^[+-]?\d+(\.\d+)?$/.test(v)) {
    display.value = String(-Number(v));
  } else {
    // otherwise append unary - for next number
    display.value += '(-1)*';
  }
}

/* ---------- Memory ---------- */
function memoryAdd(){ 
  try{
    const val = evaluateExpression(display.value || '0');
    memoryValue += Number(val) || 0;
    memDisplay.textContent = 'M: ' + memoryValue;
  }catch(e){}
}
function memorySub(){ 
  try{
    const val = evaluateExpression(display.value || '0');
    memoryValue -= Number(val) || 0;
    memDisplay.textContent = 'M: ' + memoryValue;
  }catch(e){}
}
function memoryRecall(){ press(String(memoryValue)); }

/* ---------- Special ops ---------- */
function percent(){
  // convert last number to percent (divide by 100)
  // naive: if expression ends with number, replace it
  const m = display.value.match(/(.*?)(\d+(\.\d+)?)$/);
  if(m){
    display.value = m[1] + String(Number(m[2]) / 100);
  }
}
function factorial(){
  // apply factorial to last integer (n!)
  const m = display.value.match(/(.*?)(\d+)$/);
  if(!m) return;
  const n = Number(m[2]);
  if(!Number.isInteger(n) || n < 0 || n > 170){ // factorial safe range
    display.value = 'Error';
    return;
  }
  let f = 1;
  for(let i=2;i<=n;i++) f *= i;
  display.value = m[1] + String(f);
}

/* ---------- Calculation flow ---------- */
function calculate(){
  const expr = display.value;
  if(!expr) return;
  smallDisplay.textContent = expr;
  try{
    const result = evaluateExpression(expr);
    display.value = String(result);
    pushHistory(expr + ' = ' + result);
  }catch(e){
    display.value = 'Error';
  }
}

/* ---------- History ---------- */
function pushHistory(text){
  const li = document.createElement('li');
  li.textContent = text;
  li.onclick = () => { display.value = text.split(' = ')[0]; };
  historyEl.prepend(li);
}

/* ---------- Tokenizer & Parser (Shunting-yard) ---------- */

// Operators meta: precedence and associativity
const OPERATORS = {
  '+': {prec:1, assoc:'L'},
  '-': {prec:1, assoc:'L'},
  '*': {prec:2, assoc:'L'},
  '/': {prec:2, assoc:'L'},
  '^': {prec:3, assoc:'R'}
};

// Recognized functions
const FUNCTIONS = new Set(['sin','cos','tan','asin','acos','atan','ln','log','sqrt']);

// Tokenize expression
function tokenize(s){
  const tokens = [];
  let i = 0;
  while(i < s.length){
    const ch = s[i];
    if(/\s/.test(ch)){ i++; continue; }

    // number (digit or dot)
    if(/\d|\./.test(ch)){
      let num = ch;
      i++;
      while(i < s.length && /[\d.]/.test(s[i])){
        num += s[i++];
      }
      tokens.push({type:'number', value:num});
      continue;
    }

    // letter -> function or constant
    if(/[a-zA-Z]/.test(ch)){
      let id = ch;
      i++;
      while(i < s.length && /[a-zA-Z0-9]/.test(s[i])) id += s[i++];
      id = id.toLowerCase();
      if(id === 'pi') tokens.push({type:'number', value: String(Math.PI)});
      else if(id === 'e') tokens.push({type:'number', value: String(Math.E)});
      else if(FUNCTIONS.has(id)) tokens.push({type:'func', value:id});
      else throw new Error('Unknown identifier: ' + id);
      continue;
    }

    // parentheses
    if(ch === '(' || ch === ')'){ tokens.push({type:'paren', value:ch}); i++; continue; }

    // operators + - * / ^ 
    if(/[\+\-\*\/\^]/.test(ch)){
      // handle unary minus: if it's at start or after '(' or another operator -> unary
      if(ch === '-' ){
        const prev = tokens[tokens.length - 1];
        if(!prev || (prev.type === 'op' || prev.type === 'paren' && prev.value === '(' || prev.type === 'func')){
          // represent unary minus as 'u-' function -> push number -1 and '*' (or special token)
          // Simpler: push '0' then '-' (turn unary into binary subtract from 0)
          tokens.push({type:'number', value:'0'});
        }
      }
      tokens.push({type:'op', value:ch});
      i++;
      continue;
    }

    // factorial !
    if(ch === '!'){ tokens.push({type:'op', value:'!'}); i++; continue; }

    // percent %
    if(ch === '%'){ tokens.push({type:'op', value:'%'}); i++; continue; }

    throw new Error('Unknown char: ' + ch);
  }
  return tokens;
}

// Shunting-yard: infix tokens -> postfix
function infixToPostfix(tokens){
  const out = [];
  const ops = [];
  for(let t of tokens){
    if(t.type === 'number'){ out.push(t); }
    else if(t.type === 'func'){ ops.push(t); }
    else if(t.type === 'op'){
      if(t.value === '!' || t.value === '%'){ // postfix unary ops have high precedence
        // treat as highest precedence unary postfix
        while(ops.length && ((ops[ops.length-1].type === 'op' && precedence(ops[ops.length-1]) >= 4) || ops[ops.length-1].type === 'func')){
          out.push(ops.pop());
        }
        ops.push({...t, _unaryPostfix:true});
      } else {
        while(ops.length && (
          (ops[ops.length-1].type === 'func') ||
          (ops[ops.length-1].type === 'op' && ((assoc(t.value) === 'L' && precedence(ops[ops.length-1]) >= precedence(t)) || (assoc(t.value) === 'R' && precedence(ops[ops.length-1]) > precedence(t))))
        )){
          out.push(ops.pop());
        }
        ops.push(t);
      }
    }
    else if(t.type === 'paren'){
      if(t.value === '(') ops.push(t);
      else {
        // pop until '('
        while(ops.length && !(ops[ops.length-1].type === 'paren' && ops[ops.length-1].value === '(')){
          out.push(ops.pop());
        }
        if(!ops.length) throw new Error('Mismatched parentheses');
        ops.pop(); // pop '('
        // if top is function, pop it to output
        if(ops.length && ops[ops.length-1].type === 'func') out.push(ops.pop());
      }
    }
  }
  while(ops.length){
    const op = ops.pop();
    if(op.type === 'paren') throw new Error('Mismatched parentheses');
    out.push(op);
  }
  return out;
}
function precedence(opToken){
  if(opToken.type === 'op'){
    const v = opToken.value;
    if(v === '+' || v === '-') return 1;
    if(v === '*' || v === '/') return 2;
    if(v === '^') return 3;
    if(v === '!' || v === '%') return 4;
  }
  if(opToken.type === 'func') return 5;
  return 0;
}
function assoc(op){
  return OPERATORS[op] ? OPERATORS[op].assoc : 'L';
}

/* ---------- Evaluator for postfix ---------- */
function applyOperator(op, a, b){
  a = Number(a); b = Number(b);
  switch(op){
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    case '^': return Math.pow(a, b);
    default: throw new Error('Unknown binary op ' + op);
  }
}
function applyPostfixUnary(op, a){
  a = Number(a);
  if(op === '!'){
    if(!Number.isInteger(a) || a < 0 || a > 170) throw new Error('Bad factorial');
    let f = 1;
    for(let i=2;i<=a;i++) f *= i;
    return f;
  }
  if(op === '%'){ return a / 100; }
  throw new Error('Unknown postfix op ' + op);
}
function applyFunction(fn, a){
  a = Number(a);
  switch(fn){
    case 'sin': return Math.sin(a);
    case 'cos': return Math.cos(a);
    case 'tan': return Math.tan(a);
    case 'asin': return Math.asin(a);
    case 'acos': return Math.acos(a);
    case 'atan': return Math.atan(a);
    case 'ln': return Math.log(a);
    case 'log': return Math.log10 ? Math.log10(a) : Math.log(a)/Math.LN10;
    case 'sqrt': return Math.sqrt(a);
    default: throw new Error('Unknown function ' + fn);
  }
}

function evaluatePostfix(postfix){
  const st = [];
  for(let token of postfix){
    if(token.type === 'number') st.push(Number(token.value));
    else if(token.type === 'op'){
      if(token._unaryPostfix){
        const a = st.pop();
        st.push(applyPostfixUnary(token.value, a));
      } else {
        // binary
        const b = st.pop();
        const a = st.pop();
        st.push(applyOperator(token.value, a, b));
      }
    } else if(token.type === 'func'){
      const a = st.pop();
      st.push(applyFunction(token.value, a));
    }
  }
  if(st.length !== 1) throw new Error('Invalid expression');
  return st[0];
}

/* ---------- Top-level evaluate ---------- */
function evaluateExpression(expr){
  // sanitize: remove commas and handle unicode minus
  expr = expr.replace(/,/g,'').replace(/−/g,'-');
  const tokens = tokenize(expr);
  const postfix = infixToPostfix(tokens);
  const value = evaluatePostfix(postfix);
  // round to sensible precision if necessary
  return Number.isFinite(value) ? Math.round(value * 1e12) / 1e12 : value;
}

/* ---------- Keyboard support ---------- */
window.addEventListener('keydown', (e) => {
  if(e.key >= '0' && e.key <= '9') press(e.key);
  else if(e.key === '.') press('.');
  else if(e.key === 'Enter') { e.preventDefault(); calculate(); }
  else if(e.key === 'Backspace') clearOne();
  else if(e.key === 'Escape') clearAll();
  else if(['+','-','*','/','^','(',')'].includes(e.key)) press(e.key);
});

/* ---------- Theme toggle & clear history ---------- */
document.getElementById('themeToggle').onclick = () => {
  document.body.classList.toggle('light');
  // simple style inversion
  if(document.body.classList.contains('light')){
    document.body.style.background = 'linear-gradient(180deg,#f6f8fb,#e9eef6)';
    document.documentElement.style.setProperty('--accent','#0077cc');
    document.documentElement.style.setProperty('--bg','#f6f8fb');
  } else {
    document.body.style.background = 'linear-gradient(180deg,#071019,#0f1720)';
  }
};
document.getElementById('clearHistory').onclick = () => historyEl.innerHTML = '';
