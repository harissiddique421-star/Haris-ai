package com.myraa.mobile;

import org.json.*;

/** Reading market data: candle rows, the provider's own error answers, and what may be put in a request. */
public final class TradeDataCheck {
  private static void check(boolean ok,String what){if(!ok)throw new AssertionError(what);}
  private static String problem(String json) throws JSONException {try{TradeData.twelveRows(new JSONObject(json));return "";}catch(TradeData.Problem e){return e.getMessage();}}
  private static String refused(String source,String code,String frame,String key){try{TradeData.candles(source,code,frame,key,0);return "";}catch(TradeData.Problem e){return e.getMessage();}}
  public static void main(String[] a) throws Exception {
    JSONArray r=TradeData.twelveRows(new JSONObject("{\"status\":\"ok\",\"values\":[{\"datetime\":\"2026-12-24 15:00:00\",\"open\":\"3635.99\",\"high\":\"3662.08\",\"low\":\"3632.26\",\"close\":\"3656.67\"},{\"datetime\":\"2026-12-25\",\"open\":\"1\",\"high\":\"2\",\"low\":\"0.5\",\"close\":\"1.5\",\"volume\":\"70\"}]}"));
    check(r.length()==2&&r.getJSONArray(0).getLong(0)==1798124400000L,"times are read as UTC");
    check(r.getJSONArray(0).getDouble(4)==3656.67&&r.getJSONArray(1).getDouble(5)==70,"prices and volume");
    check(r.getJSONArray(1).getLong(0)==1798156800000L,"daily candles have a date only");
    check(problem("{\"status\":\"error\",\"code\":429,\"message\":\"x\"}").contains("limit"),"limit reached is explained");
    check(problem("{\"status\":\"error\",\"code\":401}").contains("key"),"wrong key is explained");
    check(!refused("binance","BTCUSDT&x=1","1h",null).isEmpty(),"only a plain market name goes in the address");
    check(!refused("binance","BTCUSDT","2h",null).isEmpty(),"unknown time frame");
    check(refused("twelve","EUR/USD","1h","").contains("key"),"forex without a key");
    check(TradeData.validKey("0123456789abcdef0123456789abcdef")&&!TradeData.validKey("short")&&!TradeData.validKey("0123456789abcdef\r\nX: y"),"key format");
    System.out.println("TradeDataCheck passed");
  }
}
