import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
const PENDING_KEY='@arivly_phone_otp_pending';
const messages: Record<string,string> = {
  invalid_phone: '8 оронтой утасны дугаараа оруулна уу.', terms_required: 'Үйлчилгээний нөхцөлийг зөвшөөрнө үү.',
  cooldown: 'Шинэ код авахын өмнө 60 секунд хүлээнэ үү.', rate_limited: 'Код авах оролдлогын хязгаарт хүрсэн. Нэг цагийн дараа оролдоно уу.',
  phone_registered: 'Энэ дугаар бүртгэлтэй байна. Нэвтрэх эсвэл нууц үг сэргээхийг сонгоно уу.',
  phone_not_registered: 'Энэ дугаар бүртгэлгүй байна. Эхлээд бүртгүүлнэ үү.', invalid_code: 'Баталгаажуулах код буруу байна.',
  code_expired: 'Кодын хугацаа эсвэл оролдлогын хязгаар дууссан. Шинэ код авна уу.', busy: 'Бүртгэлийг боловсруулж байна. Түр хүлээнэ үү.',
  weak_password: 'Нууц үг 6–128 тэмдэгттэй байна.', sms_unavailable: 'SMS үйлчилгээ түр боломжгүй байна.',
  sms_send_failed: 'SMS илгээгдсэнгүй. Түр хүлээгээд дахин оролдоно уу.',
};
async function invoke(body: object) {
  const { data,error } = await supabase.functions.invoke('phone-otp',{body});
  if(error || data?.error) {
    const details=data?.error ? data : await error?.context?.json?.().catch(()=>null);
    throw new Error(messages[details?.error] ?? 'Холболтоо шалгаад дахин оролдоно уу.');
  }
  return data;
}
export async function requestPhoneOtp(phone:string,purpose:'signup'|'recovery') {
  const data=await invoke({action:'request',phone,purpose,termsAccepted:purpose==='signup'});
  if(!data?.challengeId) throw new Error('Код илгээсэн эсэх баталгаажаагүй байна.');
  const pending={...data,phone,purpose,expiresAt:Date.now()+300000,retryAt:Date.now()+60000};
  await AsyncStorage.setItem(PENDING_KEY,JSON.stringify(pending)).catch(()=>{});
  return pending;
}
export async function resumeOrRequestPhoneOtp(phone:string,purpose:'signup'|'recovery') {
  try {
    const pending=JSON.parse(await AsyncStorage.getItem(PENDING_KEY)??'null');
    if(pending?.phone===phone && pending?.purpose===purpose && typeof pending.challengeId==='string' && pending.expiresAt>Date.now()) return pending;
  }catch{/* Local cache must never prevent requesting a fresh code. */}
  return requestPhoneOtp(phone,purpose);
}
export async function completePhoneOtp(challengeId:string,code:string,password:string) {
  const data=await invoke({action:'complete',challengeId,code,password});
  if(!data?.ok) throw new Error('Бүртгэл баталгаажаагүй байна. Дахин оролдоно уу.');
  await AsyncStorage.removeItem(PENDING_KEY).catch(()=>{});
}
