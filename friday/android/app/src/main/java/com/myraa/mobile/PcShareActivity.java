package com.myraa.mobile;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.util.*;

/**
 * "Send to my PC" in Android's Share list, in Settings > PC and by voice. It shows how far the file is and stays open until
 * it has arrived, because Android may stop an app that nobody sees. Files go only to the PC the owner paired.
 */
public class PcShareActivity extends Activity {
  private static final String CHOOSE="com.myraa.mobile.PC_CHOOSE";private static final int PICK=71,MOST=30;
  private TextView text;private ProgressBar bar;private Button close;private volatile boolean stopped;private boolean started;

  static Intent choose(Context c){return new Intent(c,PcShareActivity.class).setAction(CHOOSE);}
  static Intent send(Context c,Uri file){return new Intent(c,PcShareActivity.class).setAction(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM,file);}

  @Override public void onCreate(Bundle saved){
    super.onCreate(saved);
    float d=getResources().getDisplayMetrics().density;int pad=Math.round(24*d);
    LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(pad,pad,pad,pad);box.setMinimumWidth(Math.round(300*d));
    text=new TextView(this);text.setTextSize(17);text.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);box.addView(text);
    bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);bar.setMax(1000);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=p.bottomMargin=pad/2;box.addView(bar,p);
    close=new Button(this);close.setText("Stop");close.setOnClickListener(v->finish());box.addView(close);
    setContentView(box);setFinishOnTouchOutside(false);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if(!Activation.isActivated(this)||!PcLink.paired(this)){end("No PC is connected yet. Open Friday, then Settings, then PC, and connect it first.");return;}
    // After a rotation or restart Android may show this screen again; the same files must not go twice.
    if(saved!=null&&saved.getBoolean("started")){end("This was stopped. Share the file again.");return;}
    if(CHOOSE.equals(getIntent().getAction())){
      if(saved!=null)return;text.setText("Choose what to send to your PC.");
      try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true),PICK);}catch(ActivityNotFoundException e){end("This phone has no file list.");}
      return;
    }
    List<Uri> files=new ArrayList<>();Intent in=getIntent();
    try{
      if(Intent.ACTION_SEND_MULTIPLE.equals(in.getAction())){ArrayList<Uri> l=in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);if(l!=null)files.addAll(l);}
      else{Uri u=in.getParcelableExtra(Intent.EXTRA_STREAM);if(u!=null)files.add(u);}
    }catch(RuntimeException ignored){}
    String words=in.getStringExtra(Intent.EXTRA_TEXT);
    if(files.isEmpty()&&words!=null&&!words.trim().isEmpty()){start(null,words);return;}
    start(files,null);
  }
  @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putBoolean("started",started);}
  @Override protected void onActivityResult(int request,int result,Intent data){
    super.onActivityResult(request,result,data);if(request!=PICK)return;
    List<Uri> files=new ArrayList<>();
    if(result==RESULT_OK&&data!=null){ClipData many=data.getClipData();if(many!=null)for(int i=0;i<many.getItemCount();i++)files.add(many.getItemAt(i).getUri());else if(data.getData()!=null)files.add(data.getData());}
    if(files.isEmpty()){finish();return;}
    start(files,null);
  }
  @Override protected void onDestroy(){stopped=true;super.onDestroy();}

  private void start(List<Uri> files,String words){
    if(words==null&&(files.isEmpty()||files.size()>MOST)){end(files.isEmpty()?"There was no file to send.":"Send at most "+MOST+" files at a time.");return;}
    started=true;text.setText("Looking for your PC...");
    new Thread(()->{
      int sent=0,all=words!=null?1:files.size();String last="";
      try{
        PcWire.Talk pc=PcLink.line(this);
        for(int i=0;i<all&&!stopped;i++){
          String name;long size=0;InputStream in;
          if(words!=null){byte[] b=words.getBytes("UTF-8");in=new ByteArrayInputStream(b);size=b.length;name="Text from phone.txt";}
          else{
            Uri u=files.get(i);name="File from phone";
            // Only what another app shares with us; never a path inside FRIDAY's own storage.
            if(!"content".equals(u.getScheme())||String.valueOf(u.getAuthority()).contains(getPackageName()))throw new IOException("not shared");
            try(Cursor q=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){if(q!=null&&q.moveToFirst()){if(!q.isNull(0))name=q.getString(0);if(!q.isNull(1))size=q.getLong(1);}}catch(RuntimeException ignored){}
            in=getContentResolver().openInputStream(u);if(in==null)throw new IOException("no stream");
          }
          final String shown=(all>1?(i+1)+" of "+all+": ":"")+name;final long total=size;show("Sending "+shown,0,total);
          try(InputStream from=in){last=PcWire.bring(body->{if(stopped)throw new PcWire.Problem("file","Stopped.");return pc.say(body);},UUID.randomUUID().toString(),name,size,from,at->show("Sending "+shown,at,total));}
          sent++;
        }
        if(!stopped)end(all==1?last+" is on your PC, in Downloads, in the Friday folder.":"All "+all+" files are on your PC, in Downloads, in the Friday folder.");
      }catch(PcWire.Problem e){end((sent>0?sent+" of "+all+" files were sent. ":"")+e.getMessage());}
      catch(IOException|RuntimeException e){ControlLog.i("pc: a file was not sent ("+e.getClass().getSimpleName()+")");end((sent>0?sent+" of "+all+" files were sent. ":"")+"This phone could not read the file.");}
    },"friday-pc-send").start();
  }
  private void show(String what,long at,long total){runOnUiThread(()->{text.setText(what);bar.setIndeterminate(total<=0);if(total>0)bar.setProgress((int)Math.min(1000,at*1000/total));});}
  private void end(String what){runOnUiThread(()->{text.setText(what);bar.setVisibility(View.GONE);close.setText("Close");getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);});}
}
