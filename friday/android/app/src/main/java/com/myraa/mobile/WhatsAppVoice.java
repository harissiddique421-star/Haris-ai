package com.myraa.mobile;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * What FRIDAY looks for on WhatsApp's screen to play a voice note or share it to herself (see PhoneController).
 * Plain text rules without Android, so they are tested on a computer (WhatsAppVoiceCheck).
 *
 * Only these exact labels are ever pressed. Delete, Forward, Report and everything else is never touched, so a
 * WhatsApp screen that looks different ends in "not found", not in a wrong tap.
 */
final class WhatsAppVoice {
  private WhatsAppVoice(){}

  private static final Set<String> SHARE=new HashSet<>(Arrays.asList("share","share via","share…","share...","شیئر کریں","اشتراک کریں","शेयर करें","साझा करें"));
  private static final Set<String> MORE=new HashSet<>(Arrays.asList("more options","more","مزید اختیارات","ज़्यादा विकल्प","अधिक विकल्प"));
  private static final Set<String> OWN=new HashSet<>(Arrays.asList("sent","delivered","read","played","pending","seen"));

  private static String clean(String label){return label==null?"":label.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+"," ");}

  /** The play button of a voice note in a chat ("Play voice message", "Play voice message, 0:12", "Play"). */
  static boolean play(String label){
    String l=clean(label);
    return l.equals("play")||l.startsWith("play voice message")||l.startsWith("play voice note")||l.startsWith("play audio")
      ||l.startsWith("وائس میسج چلائیں")||l.startsWith("صوتی پیغام چلائیں")||l.startsWith("वॉइस मैसेज चलाएं");
  }
  static boolean share(String label){return SHARE.contains(clean(label));}
  static boolean more(String label){return MORE.contains(clean(label));}
  /** The open chat is this person's: WhatsApp's chat title is the saved name, or the number itself. Never "nearly". */
  static boolean chatOf(String title,String name,String phone){
    String t=clean(title);if(t.isEmpty())return false;
    if(t.equals(clean(name)))return true;
    String digits=t.replaceAll("[^0-9]","");
    return digits.length()>=8&&digits.equals(phone==null?"":phone.replaceAll("[^0-9]",""));
  }
  /** A delivery tick next to the message: the user sent this one themselves. */
  static boolean own(String label){return OWN.contains(clean(label));}
}
