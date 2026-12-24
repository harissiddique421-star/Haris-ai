package com.myraa.mobile;

import java.io.*;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

/**
 * Price candles for FRIDAY's trading analysis, read only: nothing here can place an order or see an account.
 * Crypto (and the gold token PAXG) come from Binance's public market data address, which needs no key. Forex, spot
 * gold and US shares come from Twelve Data with the user's own free key. Only the market and time frame are sent.
 * No Android classes, so it is checked on the computer (TradeDataCheck). Call it off the main thread.
 */
final class TradeData {
  private TradeData(){}
  static final int WANT=5000;
  private static final int PAGE=1000,MAX_BYTES=3_000_000;
  private static final List<String> FRAMES=Arrays.asList("5m","15m","1h","4h","1d");
  private static final long[] MS={300_000L,900_000L,3_600_000L,14_400_000L,86_400_000L};
  private static final String[] TWELVE={"5min","15min","1h","4h","1day"};

  static final class Problem extends Exception { Problem(String m){super(m);} }

  static boolean validKey(String k){return k!=null&&k.matches("[A-Za-z0-9]{16,64}");}

  /** Rows [open time ms, open, high, low, close, volume], oldest first. */
  static JSONArray candles(String source,String code,String frame,String key,long now) throws Problem {
    int f=FRAMES.indexOf(frame);
    if(f<0||code==null||!code.matches("[A-Z0-9][A-Z0-9./]{0,19}"))throw new Problem("Yeh market ya time frame theek nahi.");
    try{return "binance".equals(source)?binance(code,frame,MS[f],now):twelve(code,TWELVE[f],key);}
    catch(IOException|JSONException e){throw new Problem("Market data tak rasta nahi mila. Internet check kar ke dobara koshish karein.");}
  }

  private static JSONArray binance(String code,String frame,long step,long now) throws IOException,JSONException,Problem {
    // Pages are asked oldest first, so they join up without gaps or repeats.
    JSONArray all=new JSONArray();long from=now-now%step-step*(WANT-1),last=-1;
    for(int page=0;page<WANT/PAGE;page++){
      Reply r=get("https://data-api.binance.vision/api/v3/klines?symbol="+code+"&interval="+frame+"&limit="+PAGE+"&startTime="+from,null);
      if(r.status==400)throw new Problem(code+" Binance par nahi mila.");
      if(r.status==429||r.status==418)throw new Problem("Binance ne thori der ke liye roka hai. Ek minute baad dobara karein.");
      if(r.status!=200)throw new Problem("Binance ka data is waqt nahi mil raha ("+r.status+").");
      JSONArray rows=new JSONArray(r.body);if(rows.length()==0)break;
      for(int i=0;i<rows.length();i++){JSONArray x=rows.getJSONArray(i);long t=x.getLong(0);if(t<=last)continue;last=t;all.put(row(t,x.getDouble(1),x.getDouble(2),x.getDouble(3),x.getDouble(4),x.getDouble(5)));}
      from=last+step;if(rows.length()<PAGE||from>now)break;
    }
    return all;
  }

  private static JSONArray twelve(String code,String interval,String key) throws IOException,JSONException,Problem {
    if(!validKey(key))throw new Problem("Is market ke liye Twelve Data ki API key chahiye.");
    Reply r=get("https://api.twelvedata.com/time_series?symbol="+URLEncoder.encode(code,"UTF-8")+"&interval="+interval+"&outputsize="+WANT+"&timezone=UTC&order=ASC",key);
    return twelveRows(new JSONObject(r.body));
  }
  /** Twelve Data reports problems inside the answer ("status":"error" with a code). */
  static JSONArray twelveRows(JSONObject v) throws JSONException,Problem {
    if("error".equals(v.optString("status"))||!v.has("values")){
      int code=v.optInt("code");
      throw new Problem(code==401?"Twelve Data ne key qubool nahi ki. Trading screen mein key dobara dalein.":code==429?"Twelve Data ki free limit (8 requests har minute, 800 har din) poori ho gayi. Thori der baad karein.":code==403?"Yeh market Twelve Data ke free plan mein nahi hai.":"Twelve Data par yeh market nahi mili.");
    }
    JSONArray in=v.getJSONArray("values"),out=new JSONArray();
    SimpleDateFormat full=new SimpleDateFormat("yyyy-MM-dd HH:mm:ss",Locale.US),day=new SimpleDateFormat("yyyy-MM-dd",Locale.US);
    full.setTimeZone(TimeZone.getTimeZone("UTC"));day.setTimeZone(TimeZone.getTimeZone("UTC"));
    for(int i=0;i<in.length();i++){
      JSONObject x=in.getJSONObject(i);String at=x.getString("datetime");
      try{out.put(row((at.length()>10?full:day).parse(at).getTime(),x.getDouble("open"),x.getDouble("high"),x.getDouble("low"),x.getDouble("close"),x.optDouble("volume",0)));}catch(ParseException ignored){}
    }
    return out;
  }
  private static JSONArray row(long t,double... v) throws JSONException {JSONArray r=new JSONArray().put(t);for(double d:v)r.put(d);return r;}

  private static final class Reply { final int status;final String body;Reply(int s,String b){status=s;body=b;} }
  private static Reply get(String url,String key) throws IOException {
    HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
    try{
      c.setInstanceFollowRedirects(false);c.setConnectTimeout(10_000);c.setReadTimeout(20_000);c.setRequestProperty("Accept","application/json");
      // The key goes in a header, so it is never part of an address that could end up in a log.
      if(key!=null)c.setRequestProperty("Authorization","apikey "+key);
      int status=c.getResponseCode();
      ByteArrayOutputStream out=new ByteArrayOutputStream();InputStream s=status>=400?c.getErrorStream():c.getInputStream();
      if(s!=null)try(InputStream in=s){byte[] b=new byte[16384];int n;while((n=in.read(b))>0){out.write(b,0,n);if(out.size()>MAX_BYTES)throw new IOException("too large");}}
      return new Reply(status,new String(out.toByteArray(),StandardCharsets.UTF_8));
    }finally{c.disconnect();}
  }
}
