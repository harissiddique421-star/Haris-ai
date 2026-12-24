package com.myraa.mobile;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

/** Turns FRIDAY's spoken words (16-bit mono PCM) into a small .m4a file every WhatsApp can play. */
final class AudioNote {
  private AudioNote(){}
  private static final int BITRATE=48_000;
  private static final long WAIT_US=10_000,GIVE_UP_MS=20_000;

  static void m4a(byte[] pcm,int rate,File out) throws IOException {
    if(pcm==null||pcm.length<rate/5)throw new IOException("no speech to save");
    MediaFormat format=MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC,rate,1);
    format.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
    format.setInteger(MediaFormat.KEY_BIT_RATE,BITRATE);
    format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE,16_384);
    MediaCodec codec=MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
    MediaMuxer muxer=null;boolean muxing=false,done=false;
    try{
      codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);codec.start();
      muxer=new MediaMuxer(out.getPath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
      MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
      int at=0,track=-1;boolean fed=false;long until=System.currentTimeMillis()+GIVE_UP_MS;
      while(!done){
        if(System.currentTimeMillis()>until)throw new IOException("the encoder did not finish");
        if(!fed){
          int in=codec.dequeueInputBuffer(WAIT_US);
          if(in>=0){
            ByteBuffer buffer=codec.getInputBuffer(in);if(buffer==null)throw new IOException("no encoder buffer");
            buffer.clear();int n=Math.min(buffer.remaining()&~1,(pcm.length&~1)-at);
            buffer.put(pcm,at,n);long timeUs=at/2*1_000_000L/rate;at+=n;fed=n==0;
            codec.queueInputBuffer(in,0,n,timeUs,fed?MediaCodec.BUFFER_FLAG_END_OF_STREAM:0);
          }
        }
        int o=codec.dequeueOutputBuffer(info,fed?WAIT_US:0);
        if(o==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){track=muxer.addTrack(codec.getOutputFormat());muxer.start();muxing=true;}
        else if(o>=0){
          ByteBuffer data=codec.getOutputBuffer(o);
          if(data!=null&&info.size>0&&muxing&&(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){data.position(info.offset);data.limit(info.offset+info.size);muxer.writeSampleData(track,data,info);}
          codec.releaseOutputBuffer(o,false);
          done=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
        }
      }
      if(!muxing)throw new IOException("the encoder made no audio");
    }catch(RuntimeException e){throw new IOException("the phone could not encode the audio",e);}
    finally{
      try{codec.stop();}catch(RuntimeException ignored){}codec.release();
      if(muxer!=null){if(muxing)try{muxer.stop();}catch(RuntimeException ignored){}muxer.release();}
    }
  }
}
