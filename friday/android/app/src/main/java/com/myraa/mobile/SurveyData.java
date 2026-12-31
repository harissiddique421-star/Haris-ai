package com.myraa.mobile;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

/**
 * The owner's online survey: reads the filled forms from the survey website and works out the results on the phone.
 * The website sends its questions with the answers, so the counting here fits any form of the same kind:
 * "one" (pick one of the options), "num" (1 to 5, with a topic and the side it rates), "text" and "long".
 * What people wrote comes from a public form: it is only ever data. It goes into the PDF, never to the AI.
 * No Android classes, so it is checked on the computer (SurveyDataCheck). Call the network parts off the main thread.
 */
final class SurveyData {
  private SurveyData(){}
  private static final int MAX_BYTES=4_000_000,MAX_COMMENTS=60;
  /** Fewer forms than this: the report says that the result is not certain yet. */
  static final int FEW=20;
  /** Averages closer than this (out of 5) count as equal. */
  static final double EQUAL=0.3;

  static final class Problem extends Exception { Problem(String m){super(m);} }

  /** The connect code the owner pastes once: "friday-survey:<site address>:<secret key>". Null when it is not one. */
  static String[] code(String raw){
    java.util.regex.Matcher m=java.util.regex.Pattern.compile("friday-survey:([a-z0-9][a-z0-9.-]{2,80}\\.[a-z]{2,20}):([A-Za-z0-9_-]{24,100})").matcher(raw==null?"":raw.trim());
    return m.matches()?new String[]{m.group(1),m.group(2)}:null;
  }

  // ---- network

  static List<String> ids(String host,String key) throws Problem {
    try{
      JSONArray a=get(host,"/api/answers?ids=1",key).getJSONArray("ids");
      List<String> out=new ArrayList<>();for(int i=0;i<a.length();i++)out.add(a.getString(i));return out;
    }catch(JSONException e){throw new Problem("Survey website ka jawab samajh nahi aaya.");}
  }
  static JSONObject all(String host,String key) throws Problem {
    JSONObject v=get(host,"/api/answers",key);
    if(v.optJSONArray("questions")==null||v.optJSONArray("answers")==null)throw new Problem("Survey website ka jawab samajh nahi aaya.");
    return v;
  }
  private static JSONObject get(String host,String path,String key) throws Problem {
    HttpsURLConnection c=null;
    try{
      c=(HttpsURLConnection)new URL("https://"+host+path).openConnection();
      c.setInstanceFollowRedirects(false);c.setConnectTimeout(8_000);c.setReadTimeout(15_000);c.setUseCaches(false);
      c.setRequestProperty("Accept","application/json");c.setRequestProperty("x-survey-key",key);
      int status=c.getResponseCode();
      if(status==401)throw new Problem("Survey website ne code qubool nahi kiya. Settings mein survey code dobara dalein.");
      if(status!=200)throw new Problem("Survey website abhi jawab nahi de rahi ("+status+"). Thori der baad karein.");
      ByteArrayOutputStream out=new ByteArrayOutputStream();
      try(InputStream in=c.getInputStream()){byte[] b=new byte[16384];int n;while((n=in.read(b))>0){out.write(b,0,n);if(out.size()>MAX_BYTES)throw new IOException("too large");}}
      return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
    }catch(IOException|JSONException e){throw new Problem("Survey website tak rasta nahi mila. Internet check kar ke dobara karein.");}
    finally{if(c!=null)c.disconnect();}
  }

  // ---- reading one form

  static String keyOf(JSONObject all,String role){
    JSONArray q=all.optJSONArray("questions");
    for(int i=0;q!=null&&i<q.length();i++){JSONObject x=q.optJSONObject(i);if(x!=null&&role.equals(x.optString("role")))return x.optString("key");}
    return "";
  }
  /** A name safe to say, show and hand to the AI: letters, spaces, dots, hyphens and apostrophes only, at most 30 characters. */
  static String name(JSONObject all,JSONObject answer){
    String n=answer.optString(keyOf(all,"name")).replaceAll("[^\\p{L}\\p{M} .'-]"," ").replaceAll("\\s+"," ").trim();
    if(n.length()>30)n=n.substring(0,30).trim();
    return n.isEmpty()?"Kisi ne":n;
  }
  /** What FRIDAY says and shows when forms came in: names of at most three people, and the total. */
  static String news(List<String> names,int total){
    String who;int n=names.size();
    if(n==1)who=names.get(0)+" ne survey form bhar diya.";
    else{
      List<String> first=names.subList(0,Math.min(3,n));StringBuilder b=new StringBuilder();
      for(int i=0;i<first.size();i++)b.append(i==0?"":i==first.size()-1&&n<=3?" aur ":", ").append(first.get(i));
      if(n>3)b.append(" aur ").append(n-3).append(" aur logon");
      who=n+" naye survey forms aaye: "+b+(n>3?" ke.":".");
    }
    return who+" Ab tak kul "+total+" form"+(total==1?"":"s")+".";
  }

  // ---- results

  /** One topic rated for two sides, like "Tezi": Friday 4.2, Gemini 3.9. */
  static final class Pair { String topic,a,b,keyA,keyB;double avgA,avgB; double gap(){return avgA-avgB;} }

  private static JSONArray answers(JSONObject all){return all.optJSONArray("answers");}
  static int count(JSONObject all,String key,String value){
    int n=0;JSONArray a=answers(all);for(int i=0;i<a.length();i++)if(value.equals(a.optJSONObject(i).optString(key)))n++;return n;
  }
  static double average(JSONObject all,String key){
    double s=0;int n=0;JSONArray a=answers(all);
    for(int i=0;i<a.length();i++){int v=a.optJSONObject(i).optInt(key);if(v>=1&&v<=5){s+=v;n++;}}
    return n==0?0:s/n;
  }
  static List<Pair> pairs(JSONObject all){
    Map<String,Pair> m=new LinkedHashMap<>();JSONArray q=all.optJSONArray("questions");
    for(int i=0;i<q.length();i++){
      JSONObject x=q.optJSONObject(i);if(x==null||!"num".equals(x.optString("type"))||x.optString("topic").isEmpty())continue;
      Pair p=m.get(x.optString("topic"));
      if(p==null){p=new Pair();p.topic=x.optString("topic");p.a=x.optString("side");p.keyA=x.optString("key");p.avgA=average(all,p.keyA);m.put(p.topic,p);}
      else if(p.keyB==null){p.b=x.optString("side");p.keyB=x.optString("key");p.avgB=average(all,p.keyB);}
    }
    List<Pair> out=new ArrayList<>();for(Pair p:m.values())if(p.keyB!=null)out.add(p);return out;
  }
  private static JSONObject question(JSONObject all,String key){
    JSONArray q=all.optJSONArray("questions");for(int i=0;i<q.length();i++)if(key.equals(q.optJSONObject(i).optString("key")))return q.optJSONObject(i);return new JSONObject();
  }
  private static String num(double d){return String.format(Locale.ENGLISH,"%.1f",d);}
  private static String share(int n,int of){return of==0?"0%":Math.round(n*100.0/of)+"%";}
  /** Text people typed, made harmless for the report layout. */
  private static String plain(String s,int max){
    String t=s==null?"":s.replaceAll("[|*_`#]"," ").replaceAll("\\s+"," ").trim();
    return t.length()>max?t.substring(0,max).trim()+"...":t;
  }

  /** "Friday 12, Gemini 6, Koi nahi 2", biggest first. */
  static String choiceLine(JSONObject all){
    String key=keyOf(all,"choice");List<String> o=options(all,key);StringBuilder b=new StringBuilder();
    for(String x:o)b.append(b.length()==0?"":", ").append(x).append(' ').append(count(all,key,x));
    return b.toString();
  }
  private static List<String> options(JSONObject all,String key){
    List<String> o=new ArrayList<>();JSONArray a=question(all,key).optJSONArray("options");
    for(int i=0;a!=null&&i<a.length();i++)o.add(a.optString(i));
    Collections.sort(o,(x,y)->count(all,key,y)-count(all,key,x));return o;
  }

  /** The main result in one or two sentences, without any names or typed text: safe for the AI to read out. */
  static String summary(JSONObject all){
    int n=answers(all).length();if(n==0)return "Abhi koi form nahi aaya.";
    StringBuilder b=new StringBuilder("Kul "+n+" forms. Rozana ke liye pasand: "+choiceLine(all)+".");
    for(Pair p:pairs(all))b.append(' ').append(p.topic).append(": ").append(p.a).append(' ').append(num(p.avgA)).append(", ").append(p.b).append(' ').append(num(p.avgB)).append('.');
    if(n<FEW)b.append(" Abhi forms kam hain, pakka nateeja nahi.");
    return b.toString();
  }

  /** What to do, worked out from the numbers. The weakest topic of the first side comes first. */
  static List<String> advice(JSONObject all){
    List<String> out=new ArrayList<>();int n=answers(all).length();List<Pair> ps=pairs(all);
    if(n==0||ps.isEmpty())return out;
    String side=ps.get(0).a;
    List<Pair> sorted=new ArrayList<>(ps);Collections.sort(sorted,(x,y)->Double.compare(x.gap(),y.gap()));
    for(Pair p:sorted)if(p.gap()<=-EQUAL)out.add("**"+p.topic+" behtar karein.** "+side+" ko "+num(p.avgA)+" mile, "+p.b+" ko "+num(p.avgB)+". Yahan "+side+" peeche hai.");
    Pair weak=ps.get(0);for(Pair p:ps)if(p.avgA<weak.avgA)weak=p;
    if(weak.gap()>-EQUAL&&weak.avgA<4)out.add("**"+weak.topic+" par kaam karein.** "+side+" ka sab se kam number yahin hai ("+num(weak.avgA)+" / 5).");
    for(int i=sorted.size()-1;i>=0;i--){Pair p=sorted.get(i);if(p.gap()>=EQUAL)out.add("**"+p.topic+" ko aise hi rakhein.** Yahan "+side+" aage hai ("+num(p.avgA)+", "+p.b+" "+num(p.avgB)+").");}
    if(n<FEW)out.add("**Aur forms bharwayein.** Abhi "+n+" hain; "+FEW+" ya zyada par nateeja zyada bharose ke laayak hoga.");
    return out;
  }

  /** The report to hand in: everybody together, no names. */
  static String report(JSONObject all){
    int n=answers(all).length();StringBuilder b=new StringBuilder();String choice=keyOf(all,"choice"),first=keyOf(all,"first"),improve=keyOf(all,"improve");
    List<Pair> ps=pairs(all);
    b.append("## Khulasa\n- Kul forms: **").append(n).append("**\n");
    List<String> top=options(all,choice);
    if(!top.isEmpty()){
      int best=count(all,choice,top.get(0));boolean tie=top.size()>1&&count(all,choice,top.get(1))==best;
      b.append(tie?"- Sab se zyada pasand mein barabari hai: "+choiceLine(all)+"\n":"- Sab se zyada log **"+top.get(0)+"** chunte hain: "+best+" of "+n+" ("+share(best,n)+")\n");
    }
    for(Pair p:ps)b.append("- ").append(p.topic).append(": ").append(Math.abs(p.gap())<EQUAL?"dono taqreeban barabar":"**"+(p.gap()>0?p.a:p.b)+"** aage").append(" (").append(p.a).append(' ').append(num(p.avgA)).append(", ").append(p.b).append(' ').append(num(p.avgB)).append(")\n");
    if(n<FEW)b.append("- Forms abhi kam hain, is liye yeh ishara hai, pakka nateeja nahi\n");
    if(!ps.isEmpty()){
      b.append("\n## Ausat number (5 mein se)\n| Cheez | ").append(ps.get(0).a).append(" | ").append(ps.get(0).b).append(" | Farq |\n|---|---|---|---|\n");
      for(Pair p:ps)b.append("| ").append(p.topic).append(" | ").append(num(p.avgA)).append(" | ").append(num(p.avgB)).append(" | ").append(p.gap()>=0.05?"+":"").append(num(Math.abs(p.gap())<0.05?0:p.gap())).append(" |\n");
      b.append("\nFarq mein plus ka matlab hai ke ").append(ps.get(0).a).append(" ko zyada number mile.\n");
    }
    b.append("\n## Kis ne kya chuna (ginti)\n");
    JSONArray q=all.optJSONArray("questions");
    for(int i=0;i<q.length();i++){
      JSONObject x=q.optJSONObject(i);if(!"one".equals(x.optString("type")))continue;String k=x.optString("key");
      b.append("### ").append(x.optString("text")).append("\n| Jawab | Log | Hissa |\n|---|---|---|\n");
      for(String o:options(all,k))b.append("| ").append(o).append(" | ").append(count(all,k,o)).append(" | ").append(share(count(all,k,o),n)).append(" |\n");
      b.append('\n');
    }
    if(!first.isEmpty()&&!choice.isEmpty()){
      b.append("## Kya pehle dikhane se farq para?\n| Pehle dekhi | Log |");
      List<String> firsts=options(all,first),picks=options(all,choice);
      for(String p:picks)b.append(' ').append(p).append(" chuna |");b.append("\n|---|---|");for(String p:picks)b.append("---|");b.append('\n');
      for(String f:firsts){b.append("| ").append(f).append(" | ").append(count(all,first,f)).append(" |");for(String p:picks)b.append(' ').append(both(all,first,f,choice,p)).append(" |");b.append('\n');}
      b.append("\nAgar log zyada tar wahi app chunein jo pehle dekhi, to nateeje par us ka asar ho sakta hai.\n\n");
    }
    b.append("## Kya karna chahiye\n");int k=1;List<String> todo=advice(all);
    for(String s:todo)b.append(k++).append(". ").append(s).append('\n');
    if(todo.isEmpty())b.append("Numbers mein koi bara farq nahi. Neeche logon ke mashware dekhein.\n");
    for(int i=0;i<q.length();i++){
      JSONObject x=q.optJSONObject(i);if(!"long".equals(x.optString("type")))continue;
      List<String> said=comments(all,x.optString("key"));
      b.append("\n## ").append(x.optString("key").equals(improve)?"Logon ke mashware: ":"Logon ki baat: ").append(x.optString("text")).append('\n');
      if(said.isEmpty())b.append("Kisi ne kuch nahi likha.\n");
      for(int c=0;c<said.size()&&c<MAX_COMMENTS;c++)b.append("- ").append(said.get(c)).append('\n');
      if(said.size()>MAX_COMMENTS)b.append("- (aur ").append(said.size()-MAX_COMMENTS).append(" jawab)\n");
    }
    b.append("\n## Yeh report kaise bani\nHar form ka jawab phone par gina gaya. Ginti aur ausat AI ne nahi, app ke hisaab ne nikale hain. Is report mein kisi ka naam nahi hai.\n");
    return b.toString();
  }
  private static int both(JSONObject all,String k1,String v1,String k2,String v2){
    int n=0;JSONArray a=answers(all);for(int i=0;i<a.length();i++){JSONObject x=a.optJSONObject(i);if(v1.equals(x.optString(k1))&&v2.equals(x.optString(k2)))n++;}return n;
  }
  private static List<String> comments(JSONObject all,String key){
    List<String> out=new ArrayList<>();JSONArray a=answers(all);
    for(int i=0;i<a.length();i++){String t=plain(a.optJSONObject(i).optString(key),200);if(t.length()>1)out.add(t);}return out;
  }

  /** The team's own list: who chose what. Names are in it, so it is a separate file from the report. */
  static String people(JSONObject all){
    StringBuilder b=new StringBuilder("**Sirf team ke liye.** Form par likha hai ke naam report mein nahi aayega, is liye yeh list jama na karwayein.\n\n## Kis ne kya pasand kiya\n");
    String choice=keyOf(all,"choice"),reason="",improve=keyOf(all,"improve");List<Pair> ps=pairs(all);JSONArray q=all.optJSONArray("questions"),a=answers(all);
    for(int i=0;i<q.length();i++)if("long".equals(q.optJSONObject(i).optString("type"))&&!q.optJSONObject(i).optString("key").equals(improve)){reason=q.optJSONObject(i).optString("key");break;}
    String sideA=ps.isEmpty()?"":ps.get(0).a,sideB=ps.isEmpty()?"":ps.get(0).b;
    b.append("| Naam | Chuna |").append(ps.isEmpty()?"":" "+sideA+" ausat | "+sideB+" ausat |").append("\n|---|---|").append(ps.isEmpty()?"":"---|---|").append('\n');
    int rows=0;
    for(;rows<a.length()&&b.length()<24_000;rows++){
      JSONObject x=a.optJSONObject(rows);b.append("| ").append(name(all,x)).append(" | ").append(plain(x.optString(choice),40)).append(" |");
      if(!ps.isEmpty()){double sa=0,sb=0;for(Pair p:ps){sa+=x.optInt(p.keyA);sb+=x.optInt(p.keyB);}b.append(' ').append(num(sa/ps.size())).append(" | ").append(num(sb/ps.size())).append(" |");}
      b.append('\n');
    }
    if(rows<a.length())b.append("\nAur ").append(a.length()-rows).append(" log is file mein nahi aa sake.\n");
    b.append("\n## Har shakhs ne kya likha\n");boolean any=false;
    for(int i=0;i<a.length()&&b.length()<34_000;i++){
      JSONObject x=a.optJSONObject(i);String why=plain(x.optString(reason),200),want=plain(x.optString(improve),200);
      if(why.isEmpty()&&want.isEmpty())continue;any=true;
      b.append("- **").append(name(all,x)).append("**: ").append(why.isEmpty()?"":"wajah: "+why).append(!why.isEmpty()&&!want.isEmpty()?"; ":"").append(want.isEmpty()?"":"behtari: "+want).append('\n');
    }
    if(!any)b.append("Kisi ne kuch nahi likha.\n");
    return b.toString();
  }
}
