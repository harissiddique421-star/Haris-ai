package com.myraa.mobile;

import android.app.*;
import android.content.*;
import android.os.SystemClock;
import android.security.keystore.*;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

/**
 * The owner's online survey on the phone. After the owner pastes the connect code once (Settings), FRIDAY looks about
 * every 15 minutes for new forms, says who filled one and posts a notification. On request she makes two PDFs from all
 * forms: the report without names, and the team's own list of who chose what. The secret key is kept encrypted.
 */
final class Survey {
  static final String CHECK="com.myraa.mobile.SURVEY_CHECK";
  private static final String PREFS="friday_survey",CHANNEL="friday_survey",KEY_ALIAS="friday_survey_key";
  private static final Object LOCK=new Object();
  private Survey(){}

  private static SharedPreferences prefs(Context c){return c.getApplicationContext().getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
  static boolean connected(Context c){return prefs(c).contains("cipher");}

  static JSONObject state(Context c){
    JSONObject v=new JSONObject();SharedPreferences p=prefs(c);
    try{v.put("connected",connected(c)).put("host",p.getString("host","")).put("total",seen(p).size()).put("checked",p.getLong("checked",0)).put("problem",p.getString("problem",""));}catch(JSONException ignored){}
    return v;
  }

  // ---- connecting

  /** Tries the code first and saves it only when the website accepts it. Returns "" or what is wrong. Off the main thread. */
  static String connect(Context c,String raw){
    String[] code=SurveyData.code(raw);
    if(code==null)return "Yeh survey code poora nahi. \"friday-survey:\" se shuru hone wala poora code paste karein.";
    try{
      List<String> now=SurveyData.ids(code[0],code[1]);
      Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.ENCRYPT_MODE,secret());
      String body=Base64.encodeToString(x.doFinal(code[1].getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP),iv=Base64.encodeToString(x.getIV(),Base64.NO_WRAP);
      synchronized(LOCK){
        // Forms that were there before connecting are not news.
        prefs(c).edit().clear().putString("host",code[0]).putString("cipher",body).putString("iv",iv).putStringSet("seen",new HashSet<>(now)).putLong("checked",System.currentTimeMillis()).apply();
      }
      schedule(c);ControlLog.i("survey: connected, "+now.size()+" forms");return "";
    }catch(SurveyData.Problem e){return e.getMessage();}
    catch(Exception e){ControlLog.i("survey: could not save the code ("+e.getClass().getSimpleName()+")");return "Survey code phone par save nahi hua.";}
  }
  static void disconnect(Context c){synchronized(LOCK){prefs(c).edit().clear().apply();}schedule(c);ControlLog.i("survey: disconnected");}

  private static SecretKey secret() throws Exception {
    KeyStore s=KeyStore.getInstance("AndroidKeyStore");s.load(null);
    if(s.containsAlias(KEY_ALIAS))return (SecretKey)s.getKey(KEY_ALIAS,null);
    KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return g.generateKey();
  }
  private static String key(Context c) throws SurveyData.Problem {
    SharedPreferences p=prefs(c);
    if(!connected(c))throw new SurveyData.Problem("Survey abhi Friday se jura nahi. Settings > FRIDAY > Survey mein survey code paste karein.");
    try{
      Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,Base64.decode(p.getString("iv",""),Base64.NO_WRAP)));
      return new String(x.doFinal(Base64.decode(p.getString("cipher",""),Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }catch(Exception e){throw new SurveyData.Problem("Survey code phone par parha nahi ja saka. Settings mein dobara paste karein.");}
  }
  private static Set<String> seen(SharedPreferences p){return new HashSet<>(p.getStringSet("seen",Collections.emptySet()));}

  // ---- watching for new forms

  static void schedule(Context c){
    AlarmManager a=c.getSystemService(AlarmManager.class);
    PendingIntent p=PendingIntent.getBroadcast(c,52,new Intent(c,ReminderReceiver.class).setAction(CHECK),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    if(!connected(c)){a.cancel(p);return;}
    a.setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP,SystemClock.elapsedRealtime()+60_000L,AlarmManager.INTERVAL_FIFTEEN_MINUTES,p);
  }
  /** From the alarm: the receiver stays alive until the short network check is done. */
  static void onAlarm(Context c,BroadcastReceiver.PendingResult pending){
    final Context app=c.getApplicationContext();
    new Thread(()->{try{check(app);}catch(RuntimeException e){ControlLog.i("survey: check stopped ("+e.getClass().getSimpleName()+")");}finally{pending.finish();}},"friday-survey").start();
  }
  /** One look for new forms. Nothing is said while FRIDAY is paused; those forms are news at the next look. */
  static void check(Context c){
    if(!connected(c)||Autonomy.paused(c))return;
    synchronized(LOCK){
      SharedPreferences p=prefs(c);
      try{
        String host=p.getString("host",""),key=key(c);Set<String> old=seen(p);List<String> now=SurveyData.ids(host,key);
        List<String> names=new ArrayList<>();
        if(!old.containsAll(now)){
          JSONObject all=SurveyData.all(host,key);JSONArray a=all.optJSONArray("answers");
          for(int i=0;i<a.length();i++)if(!old.contains(a.optJSONObject(i).optString("id")))names.add(SurveyData.name(all,a.optJSONObject(i)));
          now=new ArrayList<>();for(int i=0;i<a.length();i++)now.add(a.optJSONObject(i).optString("id"));
        }
        p.edit().putStringSet("seen",new HashSet<>(now)).putLong("checked",System.currentTimeMillis()).remove("problem").apply();
        if(!names.isEmpty())tell(c,SurveyData.news(names,now.size()),names.size());
      }catch(SurveyData.Problem e){p.edit().putString("problem",e.getMessage()).apply();ControlLog.i("survey: check failed");}
    }
  }
  private static void tell(Context c,String text,int count){
    ControlLog.i("survey: "+count+" new");
    // During a Live call the phone's voice would talk over FRIDAY, so then only the notification comes.
    if(!LiveVoiceService.running)new Announcer(c).sayOnce(text);
    NotificationManager m=c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(CHANNEL,"FRIDAY survey forms",NotificationManager.IMPORTANCE_HIGH));
    PendingIntent open=PendingIntent.getActivity(c,53,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    try{m.notify(8200,new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(count==1?"Naya survey form":count+" naye survey forms").setContentText(text)
      .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).build());}catch(RuntimeException ignored){}
  }

  // ---- the mobile_action "survey" (off the main thread)

  /** How many forms and the result so far. No names or typed text: those came from a public form. */
  static JSONObject status(Context c) throws SurveyData.Problem {
    JSONObject all=SurveyData.all(prefs(c).getString("host",""),key(c));
    JSONObject r=PhoneControls.result("done","Survey so far: "+SurveyData.summary(all)+" Tell the user in one or two short lines.");
    try{r.put("forms",all.optJSONArray("answers").length());}catch(JSONException ignored){}
    return r;
  }

  static final class Made { final Documents.Saved report,people;final String summary;Made(Documents.Saved r,Documents.Saved p,String s){report=r;people=p;summary=s;} }
  /** Two PDFs in Downloads/FRIDAY. Null when nobody has filled the form yet. */
  static Made report(Context c) throws Exception {
    JSONObject all=SurveyData.all(prefs(c).getString("host",""),key(c));
    if(all.optJSONArray("answers").length()==0)return null;
    Documents.Saved people=Documents.save(c,"Survey team list",SurveyData.people(all),"pdf");
    Documents.Saved report=Documents.save(c,"Survey report "+all.optString("title").replaceAll("[^\\p{L}\\p{N} ]","").trim(),SurveyData.report(all),"pdf");
    ControlLog.i("survey: report made");
    return new Made(report,people,SurveyData.summary(all));
  }
}
