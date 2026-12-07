const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function render(tab = 'login', options = {}) {
  let stateIndex = 0; const routes = [], alerts = [], requests = [];
  const events = [];
  const jsx = (type, props) => ({ type, props: props || {} });
  const exports = {};
  const modules = {
    react: {
      useState: initial => { const index = stateIndex++; return [Object.hasOwn(options.states ?? {}, index) ? options.states[index] : initial === 'login' ? tab : initial, value => events.push(value)]; },
      useRef: current => ({ current }), useEffect() {}, useCallback: fn => fn,
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': new Proxy({ StyleSheet: { create: value => value }, Platform: { OS: 'android' }, Keyboard: { dismiss() {} }, Alert: { alert: (...args) => alerts.push(args) } }, { get: (target, key) => target[key] || key }),
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { useRouter: () => ({ replace() {}, push: route => routes.push(route) }) },
    'expo-status-bar': { StatusBar: 'StatusBar' },
    '@react-navigation/native': { useIsFocused: () => true },
    '@/contexts/AuthContext': { useAuth: () => ({ signUpWithDan: () => { throw new Error('DAN must not start on tab selection'); } }) },
    '@/contexts/ThemeContext': { useTheme: () => ({ colors: {} }) },
    'lucide-react-native': new Proxy({}, { get: (_, key) => key }),
    '@/assets/logos/Logo-dark.png': 'logo',
    '@/lib/phoneOtp': { requestPhoneOtp: async (...args) => { requests.push(args); if (options.sendFailure) throw Error('SMS илгээгдсэнгүй'); return { challengeId: 'test' }; } },
    '@/lib/supabase': { supabase: { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { content: 'Synthetic terms' }, error: null }) }) }) }) } },
  };
  const source = fs.readFileSync('app/auth.tsx', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(js, { exports, require: name => { assert.ok(modules[name], name); return modules[name]; }, setTimeout() {} });
  const tree = exports.default();
  const nodes = [];
  const visit = node => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    nodes.push(node); visit(node.props?.children);
  };
  visit(tree);
  return { nodes, events, routes, alerts, requests, text: JSON.stringify(tree) };
}

test('login tab keeps password login and recovery, without duplicate legacy links', () => {
  const screen = render();
  assert.match(screen.text, /Нууц үг мартсан уу/);
  assert.equal(screen.nodes.filter(node => node.type === 'TextInput').length, 2);
  assert.doesNotMatch(screen.text, /Өмнөх Tureesly|Хуучин account|DAN баталгаажуулалт/);
  const signupTab = screen.nodes.find(node => node.props.accessibilityRole === 'tab' && node.props.children.props.children === 'Бүртгүүлэх');
  signupTab.props.onPress();
  assert.deepEqual(screen.events, ['signup']);
});

test('signup uses phone SMS first and retains DAN under it with terms consent', () => {
  const screen = render('signup');
  assert.equal(screen.nodes.filter(node => node.type === 'TextInput').length, 1);
  assert.match(screen.text, /DAN баталгаажуулалт/);
  assert.match(screen.text, /Утасны дугаар баталгаажуулах/); assert.ok(screen.text.indexOf('Утасны дугаар баталгаажуулах') < screen.text.indexOf('DAN баталгаажуулалт'));
  const signupButton = screen.nodes.find(node => node.type === 'TouchableOpacity' && node.props.children?.props?.children === 'DAN баталгаажуулалт');
  signupButton.props.onPress();
  assert.deepEqual(screen.events.slice(0, 3), ['dan', false, true]);
});

test('failed SMS stays on signup; confirmed send alone opens OTP after consent', async () => {
  for (const sendFailure of [true, false]) {
    const screen = render('signup', { sendFailure, states: { 0: '99112233', 10: 'phone', 11: true, 14: true } });
    const accept = screen.nodes.find(n => n.type === 'TouchableOpacity' && JSON.stringify(n.props.children).includes('Зөвшөөрөөд дугаараа баталгаажуулах'));
    accept.props.onPress();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(screen.requests.length, 1);
    assert.equal(screen.routes.length, sendFailure ? 0 : 1);
    assert.equal(screen.alerts.length, sendFailure ? 1 : 0);
    if (!sendFailure) assert.equal(screen.routes[0].pathname, '/otp');
  }
});
