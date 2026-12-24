package com.myraa.mobile;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/**
 * The real numbers on the home screen: processor, memory, battery and battery temperature, and the weather.
 * A value Android does not share is left out, so the screen shows a dash and never an invented number.
 */
final class HomeStats {
  private HomeStats(){}

  static JSONObject read(Context c){
    JSONObject v=new JSONObject();
    try{
      int cpu=cpuPercent(new File("/sys/devices/system/cpu"));if(cpu>=0)v.put("cpu",cpu);
      ActivityManager am=c.getSystemService(ActivityManager.class);
      if(am!=null){ActivityManager.MemoryInfo m=new ActivityManager.MemoryInfo();am.getMemoryInfo(m);if(m.totalMem>0)v.put("ram",Math.round((m.totalMem-m.availMem)*100f/m.totalMem));}
      Intent s=c.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
      if(s!=null){
        int level=s.getIntExtra(BatteryManager.EXTRA_LEVEL,-1),scale=s.getIntExtra(BatteryManager.EXTRA_SCALE,100),temp=s.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,-1);
        if(level>=0&&scale>0)v.put("battery",Math.round(level*100f/scale));
        v.put("charging",s.getIntExtra(BatteryManager.EXTRA_PLUGGED,0)!=0);
        if(temp>0)v.put("temp",Math.round(temp/10f));
      }
    }catch(JSONException|RuntimeException ignored){}
    return v;
  }

  /** Android hides the total processor load from apps, so this is how fast the cores run now, between their slowest and fastest speed; -1 when unreadable. */
  static int cpuPercent(File root){
    double sum=0;int cores=0;
    for(int i=0;i<16;i++){
      File f=new File(root,"cpu"+i+"/cpufreq");
      long now=number(new File(f,"scaling_cur_freq")),min=number(new File(f,"cpuinfo_min_freq")),max=number(new File(f,"cpuinfo_max_freq"));
      if(now<=0||min<0||max<=min)continue;
      sum+=Math.max(0,Math.min(1,(now-min)/(double)(max-min)));cores++;
    }
    return cores==0?-1:(int)Math.round(sum*100/cores);
  }
  private static long number(File f){
    try(BufferedReader r=new BufferedReader(new FileReader(f))){String s=r.readLine();return s==null?-1:Long.parseLong(s.trim());}catch(IOException|RuntimeException e){return -1;}
  }

  /** Current weather for a city name, from Open-Meteo (no key, no account). Only the city name is sent, never the phone's location. Off the main thread. */
  static JSONObject weather(String city){
    JSONObject v=new JSONObject();
    try{
      v.put("type","weather").put("city",city);
      JSONArray found=get("https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name="+URLEncoder.encode(city,"UTF-8")).optJSONArray("results");
      if(found==null||found.length()==0)return v.put("ok",false).put("reason","not_found");
      JSONObject place=found.getJSONObject(0);
      JSONObject now=get("https://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code,is_day&latitude="+place.getDouble("latitude")+"&longitude="+place.getDouble("longitude")).getJSONObject("current");
      return v.put("ok",true).put("city",place.optString("name",city)).put("temp",Math.round(now.getDouble("temperature_2m"))).put("code",now.getInt("weather_code")).put("day",now.optInt("is_day",1)==1);
    }catch(IOException|JSONException|RuntimeException e){try{v.put("ok",false).put("reason","offline");}catch(JSONException ignored){}return v;}
  }
  private static JSONObject get(String url) throws IOException,JSONException {
    HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
    try{
      c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(8000);c.setRequestProperty("Accept","application/json");
      if(c.getResponseCode()!=200)throw new IOException("status "+c.getResponseCode());
      ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[4096];int n;
      try(InputStream in=c.getInputStream()){while((n=in.read(b))>0){out.write(b,0,n);if(out.size()>65536)throw new IOException("too large");}}
      return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
    }finally{c.disconnect();}
  }
}
