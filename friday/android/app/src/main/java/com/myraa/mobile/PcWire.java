package com.myraa.mobile;

import java.io.*;
import java.math.BigInteger;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.ECPublicKey;
import java.security.spec.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.json.*;

/**
 * How the phone talks to FRIDAY on the owner's PC over the home Wi-Fi. The PC's side is link/wire.ts and both must match.
 * The 15-letter code from the PC screen holds the PC's address and a one-time secret. Both sides make fresh ECDH keys and
 * prove with the secret (stretched by PBKDF2) that nobody sits between them. Every later message is AES-256-GCM under the
 * link key and tied to a fresh number from the PC. Nothing goes through a server on the internet. No Android classes here,
 * so PcWireCheck runs it on a computer.
 */
final class PcWire {
  static final int PORT=47181,MAX_LINE=4_000_000,ROUNDS=120_000;
  private static final String LETTERS="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  private static final SecureRandom RANDOM=new SecureRandom();
  private PcWire(){}

  /** Something the user can read. `code` is the PC's own word for it, or "" when the PC could not be reached. */
  static final class Problem extends Exception { final String code;Problem(String code,String message){super(message);this.code=code;} }
  static final class Paired { String id,pc;byte[] key; }

  /** {address, secret}, or null when the code has a typing mistake. */
  static String[] readCode(String raw){
    String s=raw==null?"":raw.toUpperCase(Locale.ROOT).replaceAll("[\\s-]","");if(s.length()!=15)return null;
    for(char c:s.toCharArray())if(LETTERS.indexOf(c)<0)return null;
    long n=0;for(int i=0;i<7;i++)n=n<<5|LETTERS.indexOf(s.charAt(i));
    int a=(int)(n>>27&255),b=(int)(n>>19&255),c=(int)(n>>11&255),d=(int)(n>>3&255);
    return (n&7)==(a+3*b+5*c+7*d)%8?new String[]{a+"."+b+"."+c+"."+d,s.substring(7)}:null;
  }

  // ---- secrets

  static KeyPair keys() throws GeneralSecurityException {KeyPairGenerator g=KeyPairGenerator.getInstance("EC");g.initialize(new ECGenParameterSpec("secp256r1"));return g.generateKeyPair();}
  static byte[] point(PublicKey key){
    ECPoint w=((ECPublicKey)key).getW();byte[] out=new byte[65];out[0]=4;put(w.getAffineX(),out,1);put(w.getAffineY(),out,33);return out;
  }
  private static void put(BigInteger n,byte[] out,int at){byte[] b=n.toByteArray();int from=Math.max(0,b.length-32),len=b.length-from;System.arraycopy(b,from,out,at+32-len,len);}
  /** A key from the network. It must be a point on the curve, or the shared secret could leak the private key. */
  static PublicKey key(byte[] raw,ECParameterSpec curve) throws GeneralSecurityException {
    if(raw.length!=65||raw[0]!=4)throw new GeneralSecurityException("not a key");
    BigInteger x=new BigInteger(1,Arrays.copyOfRange(raw,1,33)),y=new BigInteger(1,Arrays.copyOfRange(raw,33,65)),p=((ECFieldFp)curve.getCurve().getField()).getP();
    if(x.compareTo(p)>=0||y.compareTo(p)>=0||!y.multiply(y).mod(p).equals(x.pow(3).add(curve.getCurve().getA().multiply(x)).add(curve.getCurve().getB()).mod(p)))throw new GeneralSecurityException("not on the curve");
    return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x,y),curve));
  }
  static byte[] mac(byte[] key,String text) throws GeneralSecurityException {Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));return m.doFinal(text.getBytes(StandardCharsets.UTF_8));}
  static byte[] stretch(String secret,byte[] salt) throws GeneralSecurityException {return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(secret.toCharArray(),salt,ROUNDS,256)).getEncoded();}
  /** {proof of the phone, proof of the PC, link key}. */
  static byte[][] finish(byte[] shared,String phonePub,String pcPub,String secret,byte[] salt,String name) throws GeneralSecurityException {
    String text="friday-link-1|"+phonePub+"|"+pcPub;byte[] s=stretch(secret,salt);
    return new byte[][]{mac(s,text+"|phone|"+name),mac(s,text+"|pc"),mac(shared,text+"|key|"+b64(s))};
  }
  static String seal(byte[] key,String about,JSONObject value) throws GeneralSecurityException {
    byte[] iv=new byte[12];RANDOM.nextBytes(iv);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,iv));c.updateAAD(about.getBytes(StandardCharsets.UTF_8));
    byte[] body=c.doFinal(value.toString().getBytes(StandardCharsets.UTF_8)),out=Arrays.copyOf(iv,12+body.length);System.arraycopy(body,0,out,12,body.length);return b64(out);
  }
  static JSONObject open(byte[] key,String about,String text) throws GeneralSecurityException,JSONException {
    byte[] b=un64(text);if(b.length<29)throw new GeneralSecurityException("short");
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,b,0,12));c.updateAAD(about.getBytes(StandardCharsets.UTF_8));
    return new JSONObject(new String(c.doFinal(b,12,b.length-12),StandardCharsets.UTF_8));
  }
  static String b64(byte[] b){return Base64.getEncoder().encodeToString(b);}
  static byte[] un64(String s) throws GeneralSecurityException {try{return Base64.getDecoder().decode(s);}catch(IllegalArgumentException e){throw new GeneralSecurityException("not base64");}}

  // ---- the network

  private static final class Line implements Closeable {
    private final Socket socket=new Socket();private final InputStream in;private final OutputStream out;
    Line(String host,int port) throws IOException {
      try{socket.connect(new InetSocketAddress(host,port),4000);socket.setSoTimeout(15_000);in=new BufferedInputStream(socket.getInputStream());out=socket.getOutputStream();}
      catch(IOException e){socket.close();throw e;}
    }
    JSONObject ask(JSONObject value) throws IOException,JSONException,Problem {
      out.write((value.toString()+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
      ByteArrayOutputStream line=new ByteArrayOutputStream();int c;
      while((c=in.read())!='\n'){if(c<0||line.size()>MAX_LINE)throw new EOFException();line.write(c);}
      JSONObject answer=new JSONObject(new String(line.toByteArray(),StandardCharsets.UTF_8));
      String error=answer.optString("error");if(!error.isEmpty())throw new Problem(error,said(error));
      return answer;
    }
    @Override public void close(){try{socket.close();}catch(IOException ignored){}}
  }
  private static String said(String error){
    if("wrong-code".equals(error))return "This code is not right. Check it on the PC and type it again.";
    if("no-code".equals(error))return "This code is over. Press Connect phone on the PC for a new one.";
    if("unknown".equals(error))return "The PC no longer knows this phone. Connect again with a new code.";
    return "The PC refused this phone.";
  }
  static final String UNREACHED="The PC did not answer. Open Friday on it and keep both on the same Wi-Fi.";

  static Paired pair(String host,int port,String secret,String name) throws Problem {
    try(Line line=new Line(host,port)){
      KeyPair mine=keys();String pub=b64(point(mine.getPublic()));
      JSONObject first=line.ask(new JSONObject().put("t","pair").put("pub",pub));String other=first.getString("pub");
      KeyAgreement agree=KeyAgreement.getInstance("ECDH");agree.init(mine.getPrivate());agree.doPhase(key(un64(other),((ECPublicKey)mine.getPublic()).getParams()),true);
      byte[][] f=finish(agree.generateSecret(),pub,other,secret,un64(first.getString("salt")),name);
      JSONObject last=line.ask(new JSONObject().put("name",name).put("proof",b64(f[0])));
      if(!MessageDigest.isEqual(f[1],un64(last.getString("proof"))))throw new Problem("not-pc","The answer did not come from your PC. Nothing was connected.");
      Paired p=new Paired();p.id=last.getString("id");p.pc=last.optString("pc","PC");p.key=f[2];return p;
    }catch(IOException e){throw new Problem("",UNREACHED);}
    catch(GeneralSecurityException|JSONException e){throw new Problem("bad","The PC sent something this app does not understand. Update Friday on both.");}
  }
  /** One round: what the phone has to say, and the PC's answer. */
  static JSONObject talk(String host,int port,String id,byte[] key,JSONObject body) throws Problem {
    try(Line line=new Line(host,port)){
      String fresh=line.ask(new JSONObject().put("t","hi").put("id",id)).getString("ch");
      return open(key,"pc|"+fresh,line.ask(new JSONObject().put("c",seal(key,"phone|"+fresh,body))).getString("c"));
    }catch(IOException e){throw new Problem("",UNREACHED);}
    catch(GeneralSecurityException|JSONException e){throw new Problem("bad","The PC's answer could not be read. Connect again with a new code.");}
  }
  // ---- files, a piece at a time; a piece that got lost is asked for or brought again

  static final int PIECE=1_000_000;private static final int TRIES=6;
  /** One exchange with the paired PC; PcLink also looks for a new address when the PC moved. */
  interface Talk { JSONObject say(JSONObject body) throws Problem; }
  interface Progress { void at(long moved); }
  private static JSONObject piece(Talk pc,JSONObject body) throws Problem {
    for(int n=1;;n++)try{
      JSONObject r=pc.say(body);String bad=r.optString("error");if(!bad.isEmpty())throw new Problem("file",bad);return r;
    }catch(Problem e){
      if("file".equals(e.code)||n==TRIES)throw e;
      try{Thread.sleep(1500L*n);}catch(InterruptedException i){Thread.currentThread().interrupt();throw e;}
    }
  }
  /** Takes the file the PC offers and writes it to `out`. */
  static void take(Talk pc,String id,long size,OutputStream out,Progress seen) throws Problem,IOException {
    try{
      for(long at=0;at<size;){
        byte[] b=un64(piece(pc,new JSONObject().put("get",id).put("at",at)).getString("data"));if(b.length==0||at+b.length>size)throw new Problem("file","The file did not arrive whole. Send it again.");
        out.write(b);at+=b.length;seen.at(at);
      }
    }catch(JSONException|GeneralSecurityException e){throw new Problem("file","The PC sent something this app does not understand. Update Friday on both.");}
  }
  /** Brings a file to the PC and returns the name it was saved under. `size` is only for the PC's progress bar; 0 when unknown. */
  static String bring(Talk pc,String id,String name,long size,InputStream in,Progress seen) throws Problem,IOException {
    byte[] now=new byte[PIECE],next=new byte[PIECE];int n=fill(in,now);long at=0;
    try{
      while(true){
        // Reading ahead tells whether this piece is the last one.
        int more=n<PIECE?0:fill(in,next);boolean last=more==0;
        JSONObject r=piece(pc,new JSONObject().put("put",id).put("name",name).put("size",size).put("at",at).put("last",last).put("data",b64(n==PIECE?now:Arrays.copyOf(now,n))));
        at+=n;if(r.optLong("at")!=at)throw new Problem("file","The file did not arrive whole. Send it again.");seen.at(at);
        if(last){if(!r.optBoolean("done"))throw new Problem("file","The PC could not save this file.");return r.optString("name",name);}
        byte[] swap=now;now=next;next=swap;n=more;
      }
    }catch(JSONException e){throw new Problem("file","The file could not be sent.");}
  }
  private static int fill(InputStream in,byte[] b) throws IOException {int n=0;while(n<b.length){int k=in.read(b,n,b.length-n);if(k<0)break;n+=k;}return n;}

  /** Asks the whole Wi-Fi where the paired PC is now (the router may have moved it). "" when nobody answers. */
  static String find(String id,int port,Collection<InetAddress> everyone){
    try(DatagramSocket s=new DatagramSocket()){
      s.setBroadcast(true);s.setSoTimeout(1500);byte[] ask=("friday-find|"+id).getBytes(StandardCharsets.UTF_8);
      for(InetAddress a:everyone)try{s.send(new DatagramPacket(ask,ask.length,a,port));}catch(IOException ignored){}
      DatagramPacket p=new DatagramPacket(new byte[200],200);s.receive(p);
      return ("friday-here|"+id).equals(new String(p.getData(),0,p.getLength(),StandardCharsets.UTF_8))?p.getAddress().getHostAddress():"";
    }catch(IOException e){return "";}
  }

  // ---- the shared plan, goals and notes

  /**
   * The phone's copy of the shared lists. Edits made here wait as "mine" until the PC has them. For everything else the PC's
   * copy is taken as it is, so a phone with a wrong clock can't keep an old version.
   */
  static final class Items {
    final Map<String,JSONObject> all=new LinkedHashMap<>();final Set<String> mine=new LinkedHashSet<>();
    Items(String saved){
      try{JSONObject v=new JSONObject(saved);JSONArray a=v.getJSONArray("all"),m=v.getJSONArray("mine");for(int i=0;i<a.length();i++)all.put(a.getJSONObject(i).getString("id"),a.getJSONObject(i));for(int i=0;i<m.length();i++)if(all.containsKey(m.getString(i)))mine.add(m.getString(i));}catch(JSONException ignored){}
    }
    String save(){try{return new JSONObject().put("all",new JSONArray(all.values())).put("mine",new JSONArray(mine)).toString();}catch(JSONException e){return "";}}
    JSONArray list(){JSONArray out=new JSONArray();for(JSONObject v:all.values())if(!v.optBoolean("gone"))out.put(v);return out;}
    /** A new item, or a change to the one with this id. Returns what is wrong, or "". */
    String edit(JSONObject in,long now){
      try{
        String id=in.optString("id");JSONObject old=all.get(id);if(!id.isEmpty()&&old==null)return "This is no longer in the list.";
        JSONObject v=old==null?new JSONObject().put("id",UUID.randomUUID().toString()).put("kind",in.optString("kind")).put("text","").put("day","").put("time","").put("done",false).put("days",new JSONArray()).put("gone",false):new JSONObject(old.toString());
        for(String k:new String[]{"text","day","time","done","days","gone"})if(in.has(k))v.put(k,in.get(k));
        if(!v.optBoolean("gone")&&v.optString("text").trim().isEmpty())return "Write something first.";
        if(old==null&&all.size()>=1500)return "The list is full. Remove old items first.";
        v.put("at",Math.max(now,old==null?0:old.optLong("at")+1));all.put(v.getString("id"),v);mine.add(v.getString("id"));return "";
      }catch(JSONException e){return "This could not be saved.";}
    }
    JSONArray waiting(){JSONArray out=new JSONArray();for(String id:mine){if(out.length()==60)break;out.put(all.get(id));}return out;}
    /** After a round: `sent` has arrived, and `news` is what the PC has changed since. */
    void arrived(JSONArray sent,JSONArray news){
      for(int i=0;i<sent.length();i++){JSONObject s=sent.optJSONObject(i),now=s==null?null:all.get(s.optString("id"));if(now!=null&&now.optLong("at")==s.optLong("at"))mine.remove(s.optString("id"));}
      for(int i=0;news!=null&&i<news.length();i++){
        JSONObject v=news.optJSONObject(i);if(v==null||v.optString("id").isEmpty())continue;String id=v.optString("id");
        if(mine.contains(id)&&all.get(id).optLong("at")>v.optLong("at"))continue;
        mine.remove(id);if(v.optBoolean("gone"))all.remove(id);else all.put(id,v);
      }
      // A deleted item is forgotten once the PC knows.
      for(Iterator<Map.Entry<String,JSONObject>> i=all.entrySet().iterator();i.hasNext();){Map.Entry<String,JSONObject> e=i.next();if(e.getValue().optBoolean("gone")&&!mine.contains(e.getKey()))i.remove();}
    }
  }
}
