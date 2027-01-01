package com.myraa.mobile;

import java.security.*;
import java.security.interfaces.ECPublicKey;
import java.util.*;
import org.json.*;

/**
 * The phone's side of the PC link. With arguments (`pair <port> <code>` or `talk <port> <id> <key> <body>`, or `take` and `bring` for a file) it talks to a
 * running PC side, which tests/phoneWire.test.ts uses to check both languages against each other.
 */
public final class PcWireCheck {
  private static void ok(boolean yes,String what){if(!yes)throw new AssertionError(what);}
  public static void main(String[] a) throws Exception {
    if(a.length>0){
      try{
        if("pair".equals(a[0])){String[] c=PcWire.readCode(a[2]);ok(c!=null,"code");PcWire.Paired p=PcWire.pair(c[0],Integer.parseInt(a[1]),c[1],"Test \u0641\u0648\u0646 1");System.out.println(new JSONObject().put("id",p.id).put("key",PcWire.b64(p.key)));}
        else if("take".equals(a[0])||"bring".equals(a[0])){
          int[] n={0};byte[] key=PcWire.un64(a[3]);PcWire.Talk pc=body->{
            JSONObject r=PcWire.talk("127.0.0.1",Integer.parseInt(a[1]),a[2],key,body);
            // The second answer gets lost on the way, so the same piece is asked for or brought again.
            if(++n[0]==2)throw new PcWire.Problem("","lost");return r;
          };
          java.io.File f=new java.io.File(a[5]);
          if("take".equals(a[0]))try(java.io.OutputStream out=new java.io.FileOutputStream(f)){PcWire.take(pc,a[4],Long.parseLong(a[6]),out,at->{});System.out.println("{}");}
          else try(java.io.InputStream in=new java.io.FileInputStream(f)){System.out.println(new JSONObject().put("name",PcWire.bring(pc,a[4],a[6],f.length(),in,at->{})));}
        }
        else System.out.println(PcWire.talk("127.0.0.1",Integer.parseInt(a[1]),a[2],PcWire.un64(a[3]),new JSONObject(a[4])));
      }catch(PcWire.Problem e){System.out.println(new JSONObject().put("code",e.code).put("problem",e.getMessage()));}
      return;
    }
    ok(PcWire.readCode("ABC")==null&&PcWire.readCode(null)==null,"short codes are refused");
    KeyPair k=PcWire.keys();byte[] point=PcWire.point(k.getPublic());
    ok(PcWire.key(point,((ECPublicKey)k.getPublic()).getParams()).equals(k.getPublic()),"a key survives the trip");
    point[40]^=1;try{PcWire.key(point,((ECPublicKey)k.getPublic()).getParams());ok(false,"a point off the curve is refused");}catch(GeneralSecurityException expected){}
    byte[] key=new byte[32];String s=PcWire.seal(key,"phone|x",new JSONObject().put("a",1));ok(PcWire.open(key,"phone|x",s).getInt("a")==1,"sealed");
    try{PcWire.open(key,"pc|x",s);ok(false,"a message for the other side is refused");}catch(GeneralSecurityException expected){}

    PcWire.Items i=new PcWire.Items("");ok(i.edit(new JSONObject().put("kind","note").put("text"," "),5).length()>0,"empty");
    ok(i.edit(new JSONObject().put("kind","note").put("text","milk"),5).isEmpty(),"add");String id=i.list().getJSONObject(0).getString("id");
    JSONArray sent=new JSONArray(i.waiting().toString());ok(sent.length()==1,"waits for the PC");
    i.edit(new JSONObject().put("id",id).put("text","milk and eggs"),4);i.arrived(sent,sent);
    ok(i.mine.contains(id)&&i.list().getJSONObject(0).getString("text").equals("milk and eggs"),"an edit made meanwhile is kept");
    sent=new JSONArray(i.waiting().toString());i.arrived(sent,null);ok(i.mine.isEmpty(),"arrived");
    i.arrived(new JSONArray(),new JSONArray().put(new JSONObject().put("id",id).put("kind","note").put("text","bread").put("at",2)));
    ok(i.list().getJSONObject(0).getString("text").equals("bread"),"the PC's copy wins even when this clock runs ahead");
    i=new PcWire.Items(i.save());ok(i.list().length()==1,"saved");
    i.edit(new JSONObject().put("id",id).put("gone",true),9);ok(i.list().length()==0&&i.waiting().length()==1,"deleted here, the PC must hear");
    i.arrived(i.waiting(),null);ok(i.all.isEmpty(),"forgotten after the PC knows");
    System.out.println("PcWireCheck passed");
  }
}
