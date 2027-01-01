package com.myraa.mobile;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import java.io.*;
import java.util.Locale;
import java.util.concurrent.*;
import org.json.JSONObject;

/** A file from the owner's PC: saved in Downloads/FRIDAY, then a notification that opens it. Nothing opens by itself. */
final class PcFiles {
  interface Done { void end(boolean ok,String message); }
  private static final String CHANNEL="friday_pc_files";
  private static final ExecutorService WORK=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"friday-pc-file");t.setDaemon(true);return t;});
  private PcFiles(){}

  static void take(Context context,JSONObject file,Done done){
    final Context c=context.getApplicationContext();final String id=file.optString("id"),name=clean(file.optString("name"));final long size=file.optLong("size",-1);
    if(size<0||id.isEmpty()){done.end(false,"The phone could not take this file.");return;}
    if(Build.VERSION.SDK_INT<29){done.end(false,"Your phone needs Android 10 or newer to take files.");return;}
    WORK.execute(()->{
      PowerManager.WakeLock awake=null;Uri uri=null;ContentResolver r=c.getContentResolver();
      try{
        awake=c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"friday:pcfile");awake.acquire(30*60_000L);
        String mime=mime(name);ContentValues v=new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME,name);v.put(MediaStore.MediaColumns.MIME_TYPE,mime);v.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/FRIDAY");v.put(MediaStore.MediaColumns.IS_PENDING,1);
        uri=r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);if(uri==null)throw new IOException("no place");
        try(OutputStream out=r.openOutputStream(uri,"w")){if(out==null)throw new IOException("no stream");PcWire.take(PcLink.line(c),id,size,out,at->{});}
        v.clear();v.put(MediaStore.MediaColumns.IS_PENDING,0);r.update(uri,v,null,null);
        tell(c,name,uri,mime);ControlLog.i("pc: a file came, "+size+" bytes");done.end(true,name+" is in Downloads on your phone, in the FRIDAY folder.");
      }catch(PcWire.Problem e){remove(r,uri);done.end(false,e.getMessage());}
      catch(IOException|RuntimeException e){remove(r,uri);ControlLog.i("pc: a file was not saved ("+e.getClass().getSimpleName()+")");done.end(false,"Your phone could not save this file. Check its free space.");}
      finally{if(awake!=null&&awake.isHeld())awake.release();}
    });
  }
  private static void remove(ContentResolver r,Uri uri){if(uri!=null)try{r.delete(uri,null,null);}catch(RuntimeException ignored){}}
  static String clean(String raw){String n=raw.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]"," ").trim();while(n.startsWith("."))n=n.substring(1);return n.isEmpty()?"File from PC":n.length()>150?n.substring(n.length()-150):n;}
  private static String mime(String name){int dot=name.lastIndexOf('.');String m=dot<0?null:MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot+1).toLowerCase(Locale.ROOT));return m==null?"application/octet-stream":m;}
  private static void tell(Context c,String name,Uri uri,String mime){
    try{
      NotificationManager m=c.getSystemService(NotificationManager.class);m.createNotificationChannel(new NotificationChannel(CHANNEL,"Files from my PC",NotificationManager.IMPORTANCE_DEFAULT));
      PendingIntent open=PendingIntent.getActivity(c,uri.hashCode(),Intent.createChooser(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
      m.notify(uri.hashCode(),new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.stat_sys_download_done).setContentTitle("File from your PC").setContentText(name).setContentIntent(open).setAutoCancel(true).build());
    }catch(RuntimeException ignored){}
  }
}
