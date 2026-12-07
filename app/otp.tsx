import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { completePhoneOtp, requestPhoneOtp, resumeOrRequestPhoneOtp } from '@/lib/phoneOtp';

export default function OtpScreen() {
  const params = useLocalSearchParams<{phone?:string;purpose?:string;consent?:string}>();
  const phone=typeof params.phone==='string'?params.phone:'';
  const purpose=params.purpose==='recovery'?'recovery':'signup';
  const permitted=/^\d{8}$/.test(phone) && (purpose==='recovery' || params.consent==='1');
  const router=useRouter();const {login}=useAuth();const {colors}=useTheme();
  const [challenge,setChallenge]=useState('');const [code,setCode]=useState('');
  const [password,setPassword]=useState('');const [confirm,setConfirm]=useState('');
  const [sending,setSending]=useState(true);const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');const [retryAt,setRetryAt]=useState(0);const [now,setNow]=useState(Date.now());
  const busy=useRef(false);const initial=useRef<{key:string;promise:ReturnType<typeof requestPhoneOtp>} | undefined>(undefined);
  const apply=(data:any)=>{
    if(!data?.challengeId)throw new Error('Код илгээсэн эсэх баталгаажаагүй. Дахин оролдоно уу.');
    setChallenge(data.challengeId);setCode('');setRetryAt(data.retryAt??Date.now()+60000);setError('');
  };
  useEffect(()=>{
    if(!permitted){setSending(false);setError('Нэвтрэх хэсгээс дугаараа оруулж үргэлжлүүлнэ үү.');return;}
    setSending(true);setChallenge('');
    let active=true;const key=phone+purpose;
    if(initial.current?.key!==key)initial.current={key,promise:resumeOrRequestPhoneOtp(`+976${phone}`,purpose)};
    void initial.current.promise.then(data=>{if(active)apply(data);}).catch(e=>{if(active){setError(e.message);setRetryAt(Date.now()+60000);}}).finally(()=>{if(active)setSending(false);});
    return()=>{active=false;};
  },[phone,purpose,permitted]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const resend=async()=>{
    if(busy.current||sending||saving||Date.now()<retryAt||!permitted)return;
    busy.current=true;setSending(true);setError('');
    try{apply(await requestPhoneOtp(`+976${phone}`,purpose));}
    catch(e){setError(e instanceof Error?e.message:'Код илгээсэнгүй.');setRetryAt(Date.now()+60000);}
    finally{busy.current=false;setSending(false);}
  };
  const finish=async()=>{
    if(busy.current||sending||saving||!challenge)return;
    if(!/^\d{6}$/.test(code)){setError('SMS-ээр ирсэн 6 оронтой кодоо оруулна уу.');return;}
    if(password.trim().length<6||password.length>128){setError('Нууц үг 6–128 тэмдэгттэй байна.');return;}
    if(password!==confirm){setError('Нууц үг давталт таарахгүй байна.');return;}
    busy.current=true;setSaving(true);setError('');
    try{
      await completePhoneOtp(challenge,code,password);
      try{await login(`+976${phone}`,password);}catch{throw new Error('Бүртгэл хадгалагдсан. Нэвтрэх хэсэгт дугаар, нууц үгээрээ нэвтэрнэ үү.');}
      router.replace('/(tabs)');
    }catch(e){setError(e instanceof Error?e.message:'Бүртгэлийг дуусгаж чадсангүй.');}
    finally{busy.current=false;setSaving(false);}
  };
  const wait=Math.max(0,Math.ceil((retryAt-now)/1000));
  const input={borderWidth:1,borderColor:colors.border,borderRadius:12,padding:16,color:colors.text,backgroundColor:colors.background,fontSize:16} as const;
  return <SafeAreaView style={{flex:1,backgroundColor:colors.backgroundSecondary}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>
      <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',alignItems:'center',padding:24}} keyboardShouldPersistTaps="handled">
        <View style={{width:'100%',maxWidth:480,gap:18}}>
          <Text style={{fontSize:26,fontWeight:'700',color:colors.text}}>{purpose==='recovery'?'Нууц үг сэргээх':'Дугаараа баталгаажуулаарай'}</Text>
          {!!challenge&&<Text style={{color:colors.textSecondary,fontSize:16,lineHeight:24}}>+976 {phone} дугаарт ирсэн SMS кодыг оруулаад нууц үгээ тохируулна уу. Код 5 минут хүчинтэй.</Text>}
          {sending&&<ActivityIndicator color={colors.primary}/>}
          {!!error&&<Text accessibilityRole="alert" style={{color:colors.error,fontSize:15}}>{error}</Text>}
          {!!challenge&&<>
          <TextInput accessibilityLabel="SMS код" placeholder="6 оронтой SMS код" placeholderTextColor={colors.textSecondary} value={code} onChangeText={v=>setCode(v.replace(/\D/g,'').slice(0,6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6} editable={!saving} style={input}/>
          <TextInput accessibilityLabel="Шинэ нууц үг" placeholder="Нууц үг (6-аас дээш тэмдэгт)" placeholderTextColor={colors.textSecondary} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" maxLength={128} editable={!saving} style={input}/>
          <TextInput accessibilityLabel="Нууц үг давтах" placeholder="Нууц үгээ давтана уу" placeholderTextColor={colors.textSecondary} value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" maxLength={128} editable={!saving} style={input} onSubmitEditing={()=>void finish()}/>
          <TouchableOpacity accessibilityRole="button" disabled={saving||sending||!challenge} onPress={()=>void finish()} style={{padding:17,borderRadius:12,alignItems:'center',backgroundColor:colors.primary,opacity:saving||sending||!challenge?0.5:1}}>
            {saving?<ActivityIndicator color={colors.buttonText}/>:<Text style={{color:colors.buttonText,fontSize:16,fontWeight:'700'}}>{purpose==='recovery'?'Нууц үг шинэчлэх':'Бүртгэл үүсгэх'}</Text>}
          </TouchableOpacity>
          </>}
          <TouchableOpacity accessibilityRole="button" disabled={sending||saving||wait>0} onPress={()=>void resend()} style={{padding:12,alignItems:'center'}}><Text style={{color:colors.primary}}>{wait?`Дахин код авах (${wait} сек)`:'Код дахин авах'}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={()=>router.replace('/auth')} style={{padding:12,alignItems:'center'}}><Text style={{color:colors.textSecondary}}>Дугаараа солих / Нэвтрэх хэсэг рүү буцах</Text></TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
