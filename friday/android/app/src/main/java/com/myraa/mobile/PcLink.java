package com.myraa.mobile;

import android.app.KeyguardManager;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import android.security.keystore.*;
import java.net.*;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

/**
 * FRIDAY on the phone and FRIDAY on the owner's PC together (Settings > PC). While this app runs, the phone calls the PC
 * every few seconds on the home Wi-Fi: it brings its battery, list edits, results and requests, and takes list edits, a few
 * narrow commands and answers back. Without a paired PC nothing here runs. See PcWire for how it is kept private.
 */
final class PcLink {
  /** The open app: runs an action in it and shows changes. */
  interface Host { boolean front();void run(String id,JSONObject action);void say(String text);void changed(); }

  private static final String PREFS="friday_pc",KEY_ALIAS="friday_pc_key";
  private static final Object LOCK=new Object();
  private static Host host;private static Thread loop;private static boolean nudged;
  private static PcWire.Items items;private static String problem="",shown="";private static long reached;
  /** Commands already taken, so that one the PC repeats runs once. The value is the result, or null while it runs. */
  private static final Map<String,JSONObject> taken=new LinkedHashMap<String,JSONObject>(){@Override protected boolean removeEldestEntry(Map.Entry<String,JSONObject> e){return size()>100;}};
  private static final Map<String,JSONObject> results=new LinkedHashMap<>();
  private static final Map<String,JSONObject> asks=new LinkedHashMap<String,JSONObject>(){@Override protected boolean removeEldestEntry(Map.Entry<String,JSONObject> e){return size()>8;}};
  /** Zero Gravity missions on the PC, as it last told, and what the owner pressed here. */
  private static JSONArray missions=new JSONArray();private static final Map<String,String> missionActs=new LinkedHashMap<>();
  /** Project ECHO: what its page on the PC shows, skills waiting to go there, and skills that came. The app tests them before it keeps them. */
  private static JSONObject echo,skillsIn;private static String skillsOut;private static int skillsNo;
  /** Cyber Arsenal of the PC: what its open page asks to see, and the newest answer. Nothing big is sent while the page is closed. */
  private static String arsenalAsk="",arsenal="";private static int arsenalNo;
  private PcLink(){}

  private static SharedPreferences prefs(Context c){return c.getApplicationContext().getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
  static boolean paired(Context c){return prefs(c).contains("cipher");}
  private static PcWire.Items items(Context c){if(items==null)items=new PcWire.Items(prefs(c).getString("items",""));return items;}

  static JSONObject state(Context c){
    synchronized(LOCK){
      JSONObject v=new JSONObject();
      try{
        boolean on=paired(c);v.put("paired",on).put("pc",prefs(c).getString("pc","PC")).put("online",on&&reached>0&&SystemClock.elapsedRealtime()-reached<75_000).put("problem",problem);
        v.put("items",on?items(c).list():new JSONArray()).put("asks",new JSONArray(asks.values())).put("missions",on?missions:new JSONArray());
        if(on&&echo!=null)v.put("echo",echo);if(on&&skillsIn!=null)v.put("skillsNo",skillsNo);if(on&&!arsenal.isEmpty())v.put("arsenalNo",arsenalNo);
      }catch(JSONException ignored){}
      return v;
    }
  }

  // ---- connecting

  /** Off the main thread. Returns "" or what is wrong. */
  static String connect(Context c,String raw){
    String[] code=PcWire.readCode(raw);if(code==null)return "This code has a typing mistake. Type all 15 letters from the PC screen.";
    String name=(Build.MANUFACTURER+" "+Build.MODEL).trim();if(name.length()>40)name=name.substring(0,40);
    try{
      PcWire.Paired p=PcWire.pair(code[0],PcWire.PORT,code[1],name);
      Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.ENCRYPT_MODE,secret());String body=PcWire.b64(x.doFinal(p.key)),iv=PcWire.b64(x.getIV());
      synchronized(LOCK){forget();prefs(c).edit().clear().putString("id",p.id).putString("host",code[0]).putString("pc",p.pc).putString("cipher",body).putString("iv",iv).apply();reached=SystemClock.elapsedRealtime();}
      ControlLog.i("pc: connected");start(c);return "";
    }catch(PcWire.Problem e){return e.getMessage();}
    catch(Exception e){ControlLog.i("pc: could not save ("+e.getClass().getSimpleName()+")");return "The connection could not be saved on this phone.";}
  }
  /** The shared lists stay on the PC; this phone's copy goes. */
  static void disconnect(Context c){synchronized(LOCK){forget();prefs(c).edit().clear().apply();LOCK.notifyAll();}ControlLog.i("pc: disconnected");}
  private static void forget(){items=null;problem="";reached=0;taken.clear();results.clear();asks.clear();missions=new JSONArray();missionActs.clear();echo=null;skillsIn=null;skillsOut=null;arsenal="";}
  private static SecretKey secret() throws Exception {
    KeyStore s=KeyStore.getInstance("AndroidKeyStore");s.load(null);
    if(s.containsAlias(KEY_ALIAS))return (SecretKey)s.getKey(KEY_ALIAS,null);
    KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return g.generateKey();
  }

  // ---- while FRIDAY runs

  static void attach(Context c,Host h){synchronized(LOCK){host=h;shown="";}start(c);}
  static void detach(Host h){synchronized(LOCK){if(host==h)host=null;}}
  /** Talk to the PC now instead of at the next turn. */
  static void nudge(){synchronized(LOCK){nudged=true;LOCK.notifyAll();}}
  private static void start(Context c){
    final Context app=c.getApplicationContext();
    synchronized(LOCK){if(!paired(app)||loop!=null&&loop.isAlive()){nudge();return;}loop=new Thread(()->run(app),"friday-pc");loop.setDaemon(true);loop.start();}
  }
  private static void run(Context c){
    int fails=0;
    while(true){
      try{if(round(c))fails=0;else fails++;}catch(RuntimeException e){fails++;ControlLog.i("pc: round stopped ("+e.getClass().getSimpleName()+")");}
      tell(c);
      synchronized(LOCK){
        if(!paired(c)){if(loop==Thread.currentThread())loop=null;return;}
        boolean front=host!=null&&host.front(),busy=waitingAnswer()||!items(c).mine.isEmpty()||!results.isEmpty()||!missionActs.isEmpty()||skillsOut!=null;
        // Out of sight and without the PC (away from home) the phone asks less and less often, to spare the battery.
        long wait=front?(fails==0?(arsenalAsk.contains("\"scan\"")?1500:4000):8000):fails==0?(busy?4000:20_000):Math.min(300_000L,20_000L<<Math.min(4,fails-1));
        if(!nudged)try{LOCK.wait(wait);}catch(InterruptedException e){return;}
        nudged=false;
      }
    }
  }
  private static boolean waitingAnswer(){for(JSONObject a:asks.values())if(!a.has("answer"))return true;return false;}
  private static void tell(Context c){
    Host h;synchronized(LOCK){String now=state(c).toString();if(now.equals(shown)||host==null)return;shown=now;h=host;}
    h.changed();
  }

  private static byte[] key(Context c) throws Exception {
    SharedPreferences p=prefs(c);Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,PcWire.un64(p.getString("iv",""))));return x.doFinal(PcWire.un64(p.getString("cipher","")));
  }
  private static JSONObject say(Context c,String id,String at,byte[] key,JSONObject body) throws PcWire.Problem {
    try{return PcWire.talk(at,PcWire.PORT,id,key,body);}
    catch(PcWire.Problem e){
      // Another computer may have this address now, so an unknown answer is a reason to look around too.
      if(!e.code.isEmpty()&&!"unknown".equals(e.code))throw e;
      String found=PcWire.find(id,PcWire.PORT,everyone());if(found.isEmpty()||found.equals(at))throw e;
      JSONObject answer=PcWire.talk(found,PcWire.PORT,id,key,body);
      synchronized(LOCK){if(id.equals(prefs(c).getString("id","")))prefs(c).edit().putString("host",found).apply();}
      return answer;
    }
  }
  /** For files: talks to the PC that is paired right now, beside the usual rounds. */
  static PcWire.Talk line(Context c) throws PcWire.Problem {
    final Context app=c.getApplicationContext();final String id;final byte[] key;
    synchronized(LOCK){if(!paired(app))throw new PcWire.Problem("file","Connect your PC first, in Settings, then PC.");id=prefs(app).getString("id","");try{key=key(app);}catch(Exception e){throw new PcWire.Problem("file","The saved connection could not be read. Connect again with a new code.");}}
    return body->{String at;synchronized(LOCK){if(!id.equals(prefs(app).getString("id","")))throw new PcWire.Problem("file","The PC was disconnected.");at=prefs(app).getString("host","");}return say(app,id,at,key,body);};
  }

  private static boolean round(Context c){
    JSONArray sentItems,sentResults,sentAsks=new JSONArray(),sentActs=new JSONArray();JSONObject body=new JSONObject();String id,at,sentSkills;byte[] key;
    synchronized(LOCK){
      SharedPreferences p=prefs(c);if(!paired(c))return false;id=p.getString("id","");at=p.getString("host","");
      try{
        key=key(c);
        sentItems=new JSONArray(items(c).waiting().toString());sentResults=new JSONArray(results.values());
        for(JSONObject a:asks.values())if(!a.has("answer"))sentAsks.put(new JSONObject().put("id",a.getString("id")).put("text",a.getString("text")));
        body.put("rev",p.getLong("rev",0)).put("items",sentItems).put("results",sentResults).put("asks",sentAsks).put("status",status(c));
        for(Map.Entry<String,String> a:missionActs.entrySet())sentActs.put(new JSONObject().put("id",a.getKey()).put("act",a.getValue()));
        if(sentActs.length()>0)body.put("missionActs",sentActs);
        if(!arsenalAsk.isEmpty())body.put("arsenal",new JSONObject(arsenalAsk));
        sentSkills=skillsOut;if(sentSkills!=null)body.put("skills",new JSONObject(sentSkills));
      }catch(Exception e){problem="The saved connection could not be read. Connect again with a new code.";return false;}
    }
    JSONObject answer;
    try{
      answer=say(c,id,at,key,body);
    }catch(PcWire.Problem e){synchronized(LOCK){problem=e.getMessage();}return false;}
    List<JSONObject> todo=new ArrayList<>();
    synchronized(LOCK){
      if(!id.equals(prefs(c).getString("id","")))return true;
      problem="";reached=SystemClock.elapsedRealtime();items(c).arrived(sentItems,answer.optJSONArray("items"));
      prefs(c).edit().putLong("rev",answer.optLong("rev")).putString("items",items.save()).putString("pc",answer.optString("pc","PC")).apply();
      for(int i=0;i<sentResults.length();i++)results.remove(sentResults.optJSONObject(i).optString("id"));
      for(int i=0;i<sentActs.length();i++){JSONObject a=sentActs.optJSONObject(i);if(a.optString("act").equals(missionActs.get(a.optString("id"))))missionActs.remove(a.optString("id"));}
      JSONArray now=answer.optJSONArray("missions");missions=now==null?new JSONArray():now;
      JSONObject guard=answer.optJSONObject("arsenal");String seen=guard==null?"":guard.toString();if(!seen.isEmpty()&&!seen.equals(arsenal)){arsenal=seen;arsenalNo++;}
      echo=answer.optJSONObject("echo");if(sentSkills!=null&&sentSkills.equals(skillsOut))skillsOut=null;
      JSONObject came=answer.optJSONObject("skills");if(came!=null){skillsIn=came;skillsNo++;}
      JSONArray said=answer.optJSONArray("answers");
      for(int i=0;said!=null&&i<said.length();i++){JSONObject a=said.optJSONObject(i),mine=a==null?null:asks.get(a.optString("id"));if(mine!=null)try{mine.put("answer",a.optString("text"));}catch(JSONException ignored){}}
      JSONArray commands=answer.optJSONArray("commands");
      for(int i=0;commands!=null&&i<commands.length();i++){
        JSONObject k=commands.optJSONObject(i);String kid=k==null?"":k.optString("id");if(!kid.matches("[A-Za-z0-9-]{6,64}"))continue;
        if(!taken.containsKey(kid)){taken.put(kid,null);todo.add(k);}else if(taken.get(kid)!=null)results.put(kid,taken.get(kid));
      }
      LOCK.notifyAll();
    }
    for(JSONObject k:todo)new Handler(Looper.getMainLooper()).post(()->{try{command(c,k);}catch(RuntimeException e){done(k.optString("id"),false,"The phone could not do this.");}});
    return true;
  }
  private static JSONObject status(Context c) throws JSONException {
    Intent b=c.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));JSONObject v=new JSONObject().put("front",host!=null&&host.front());
    if(b!=null){int level=b.getIntExtra(BatteryManager.EXTRA_LEVEL,-1),scale=b.getIntExtra(BatteryManager.EXTRA_SCALE,100);if(level>=0&&scale>0)v.put("battery",Math.round(level*100f/scale));v.put("charging",b.getIntExtra(BatteryManager.EXTRA_PLUGGED,0)!=0);}
    return v;
  }
  private static List<InetAddress> everyone(){
    List<InetAddress> out=new ArrayList<>();
    try{for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces())){if(!n.isUp()||n.isLoopback())continue;for(InterfaceAddress a:n.getInterfaceAddresses())if(a.getBroadcast()!=null&&a.getAddress().isSiteLocalAddress())out.add(a.getBroadcast());}}catch(SocketException|RuntimeException ignored){}
    return out;
  }

  // ---- what the PC may ask of the phone. Everything that FRIDAY asks about on the phone is still asked on the phone.

  private static void command(Context c,JSONObject k){
    String id=k.optString("id"),kind=k.optString("kind"),text=k.optString("text").trim();ControlLog.i("pc: asked for "+kind);
    if("ring".equals(kind)){PhoneFinder.ring(c,PhoneFinder.RING_MS,null);done(id,true,"Your phone is ringing for a minute.");return;}
    if("stop_ring".equals(kind)){PhoneFinder.stop(c);done(id,true,"Your phone stopped ringing.");return;}
    if(Autonomy.paused(c)){done(id,false,"Friday is paused on your phone. Turn the pause off there first.");return;}
    if("file".equals(kind)){JSONObject f=k.optJSONObject("file");if(f==null)done(id,false,"The phone could not take this file.");else PcFiles.take(c,f,(ok,said)->done(id,ok,said));return;}
    Host h;synchronized(LOCK){h=host;}
    if(h==null){done(id,false,"Open Friday on your phone first.");return;}
    if("say".equals(kind)){
      if(!h.front()){done(id,false,"Open Friday on your phone first, then it can speak.");return;}
      h.say(text);done(id,true,"Said on your phone.");return;
    }
    JSONObject a=new JSONObject();boolean opens=true;
    try{
      if("torch".equals(kind)){a.put("action","torch").put("on",k.optBoolean("on",true));opens=false;}
      else if("copy".equals(kind)){a.put("action","copy_text").put("text",text);opens=false;}
      else if("open_app".equals(kind))a.put("action","open_app").put("app",text);
      else if("play_youtube".equals(kind))a.put("action","play_youtube").put("query",text);
      else if("call".equals(kind))a.put("action","call").put("recipient",text).put("confirm_on_screen",true);
      else{done(id,false,"Update Friday on your phone for this.");return;}
    }catch(JSONException e){done(id,false,"The phone could not do this.");return;}
    if(opens&&!h.front()){
      if(c.getSystemService(KeyguardManager.class).isKeyguardLocked()){done(id,false,"Your phone is locked. Unlock it, then try again.");return;}
      if(!Settings.canDrawOverlays(c)){done(id,false,"Open Friday on your phone first. To allow this while it is closed, turn on Floating voice controls there.");return;}
    }
    h.run("pc-"+id,a);
  }
  private static final Set<String> WORKED=new HashSet<>(Arrays.asList("done","ok","opened","playing","started","calling","dialer_opened","sent","saved"));
  /** The result of an action that `command` started in the app. */
  static void finished(String id,JSONObject result){done(id.substring(3),WORKED.contains(result.optString("status")),result.optString("message"));}
  private static void done(String id,boolean ok,String message){
    synchronized(LOCK){if(!taken.containsKey(id))return;try{JSONObject v=new JSONObject().put("id",id).put("ok",ok).put("message",message);taken.put(id,v);results.put(id,v);}catch(JSONException ignored){}}
    nudge();
  }

  // ---- what the phone may ask of the PC

  static String edit(Context c,JSONObject in){
    synchronized(LOCK){if(!paired(c))return "Connect your PC first.";String bad=items(c).edit(in,System.currentTimeMillis());if(!bad.isEmpty())return bad;prefs(c).edit().putString("items",items.save()).apply();}
    nudge();return "";
  }
  /** What the app knows and wants to send: {"have":[...],"send":[...]}. Goes with the next round. */
  static void skills(Context c,String json){
    if(json==null||json.length()>1_500_000)return;try{new JSONObject(json);}catch(JSONException e){return;}
    synchronized(LOCK){if(!paired(c))return;skillsOut=json;}nudge();
  }
  static String takeSkills(){synchronized(LOCK){return skillsIn==null?"":skillsIn.toString();}}
  /** What the open Cyber Arsenal page wants to see, as {"scan":id,"after":number}. Empty when it was closed. */
  static void arsenal(Context c,String ask,boolean now){
    if(ask==null||ask.length()>300)return;if(!ask.isEmpty())try{new JSONObject(ask);}catch(JSONException e){return;}
    synchronized(LOCK){arsenalAsk=ask;}if(now&&paired(c))nudge();
  }
  static String takeArsenal(){synchronized(LOCK){return arsenal;}}
  /** approve or refuse a question of a mission; cancel or continue a mission. */
  static void mission(Context c,String id,String act){
    if(id==null||act==null||!id.matches("[A-Za-z0-9-]{3,80}")||!act.matches("approve|refuse|cancel|continue|deliver|scan-[a-z]{3,12}"))return;
    synchronized(LOCK){if(!paired(c))return;missionActs.put(id,act);}nudge();
  }
  /** Returns the id of the request, or "" when no PC is connected. */
  static String ask(Context c,String text){
    String t=text==null?"":text.trim();if(t.length()>1000)t=t.substring(0,1000);String id=UUID.randomUUID().toString();
    synchronized(LOCK){if(!paired(c)||t.isEmpty())return "";try{asks.put(id,new JSONObject().put("id",id).put("text",t));}catch(JSONException e){return "";}}
    nudge();return id;
  }
  /** For the voice: asks and waits up to `ms`. Off the main thread. */
  static JSONObject askAndWait(Context c,String text,long ms) throws JSONException {
    if(!paired(c))return new JSONObject().put("status","needs_setup").put("message","No PC is connected. Tell the user: on the PC open Phone and press Connect phone, then type that code here in Settings > PC.");
    String id=ask(c,text);if(id.isEmpty())return new JSONObject().put("status","invalid").put("message","Say what the PC should do.");
    long end=SystemClock.elapsedRealtime()+ms,early=SystemClock.elapsedRealtime()+12_000;
    synchronized(LOCK){
      while(true){
        JSONObject a=asks.get(id);if(a!=null&&a.has("answer"))return new JSONObject().put("status","done").put("message","The PC answered: "+a.getString("answer"));
        long now=SystemClock.elapsedRealtime();
        if(a==null||now>early&&!problem.isEmpty()){asks.remove(id);return new JSONObject().put("status","unavailable").put("message",problem.isEmpty()?"The PC was disconnected.":problem);}
        if(now>=end)return new JSONObject().put("status","started").put("message","The PC is still working on it. The answer will show in Settings > PC.");
        try{LOCK.wait(Math.min(1000,end-now));}catch(InterruptedException e){Thread.currentThread().interrupt();asks.remove(id);return new JSONObject().put("status","cancelled").put("message","Cancelled.");}
      }
    }
  }
}
