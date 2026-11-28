package uk.co.hellosausagebooks.streamfxmobile;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.inputmethod.InputMethodManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.*;
import android.widget.*;
import java.net.URI;

public class MainActivity extends Activity {
    private static final String PREFS="streamfx_mobile", KEY_SERVER="server_url";
    private static final int BG=Color.rgb(9,13,22), CARD=Color.rgb(17,24,39), BLUE=Color.rgb(37,99,235), GOLD=Color.rgb(245,158,11), WHITE=Color.rgb(248,250,252), MUTED=Color.rgb(148,163,184);
    private SharedPreferences prefs;
    private LinearLayout root;
    private WebView webView;
    private EditText addressInput;
    private TextView connectionLabel;
    private String currentUrl="";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG); getWindow().setNavigationBarColor(BG);
        prefs=getSharedPreferences(PREFS,MODE_PRIVATE); currentUrl=prefs.getString(KEY_SERVER,"");
        showConnectScreen(); if(!currentUrl.isEmpty()) connectTo(currentUrl);
    }
    private int dp(float v){return (int)(v*getResources().getDisplayMetrics().density+0.5f);}
    private GradientDrawable shape(int color,int stroke,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(stroke!=0)d.setStroke(dp(1),stroke);return d;}
    private TextView txt(String s,int size,int color,boolean bold){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private Button btn(String s,int color){Button b=new Button(this);b.setText(s);b.setTextSize(12);b.setAllCaps(false);b.setTextColor(color==GOLD?BG:WHITE);b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);b.setBackground(shape(color,color==BLUE?Color.rgb(59,130,246):0,9));b.setPadding(dp(12),dp(6),dp(12),dp(6));return b;}
    private LinearLayout col(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout.LayoutParams lp(int w,int h){return new LinearLayout.LayoutParams(w<0?w:dp(w),h<0?h:dp(h));}

    private void showConnectScreen(){
        root=col();root.setBackgroundColor(BG);root.setPadding(dp(18),dp(22),dp(18),dp(18));
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);LinearLayout content=col();content.setGravity(Gravity.CENTER_HORIZONTAL);content.setPadding(0,dp(20),0,dp(18));
        TextView brand=txt("STREAMFX",25,GOLD,true);brand.setGravity(Gravity.CENTER);content.addView(brand,lp(-1,-2));
        TextView sub=txt("MOBILE CONTROL",12,MUTED,true);sub.setGravity(Gravity.CENTER);sub.setLetterSpacing(.16f);LinearLayout.LayoutParams sl=lp(-1,-2);sl.bottomMargin=dp(24);content.addView(sub,sl);
        LinearLayout card=col();card.setPadding(dp(17),dp(18),dp(17),dp(17));card.setBackground(shape(CARD,Color.rgb(30,58,138),15));content.addView(card,lp(-1,-2));
        TextView heading=txt("CONNECT TO YOUR STREAMFX PC",16,WHITE,true);heading.setGravity(Gravity.CENTER);card.addView(heading,lp(-1,-2));
        TextView hint=txt("Your PC and phone must be on the same Wi-Fi network. Enter your PC's local IP address below.",13,MUTED,false);hint.setGravity(Gravity.CENTER);hint.setPadding(0,dp(10),0,dp(16));card.addView(hint,lp(-1,-2));
        addressInput=new EditText(this);addressInput.setSingleLine(true);addressInput.setTextSize(15);addressInput.setTextColor(WHITE);addressInput.setHintTextColor(MUTED);addressInput.setHint("http://192.168.1.100:3000");addressInput.setInputType( android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);addressInput.setPadding(dp(12),dp(12),dp(12),dp(12));addressInput.setBackground(shape(Color.rgb(11,17,32),Color.rgb(30,58,138),8));if(!currentUrl.isEmpty())addressInput.setText(currentUrl);card.addView(addressInput,lp(-1,50));
        Button connect=btn("CONNECT TO STREAMFX",GOLD);LinearLayout.LayoutParams cl=lp(-1,50);cl.topMargin=dp(12);card.addView(connect,cl);
        connect.setOnClickListener(v->{String normal=normalize(addressInput.getText().toString().trim());if(normal==null){Toast.makeText(this,"Enter your PC address, e.g. http://192.168.1.100:3000",Toast.LENGTH_LONG).show();return;}((InputMethodManager)getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(addressInput.getWindowToken(),0);connectTo(normal);});
        TextView note=txt("This app connects to your existing PC server. It does not replace or restart server.js.",12,MUTED,false);note.setGravity(Gravity.CENTER);LinearLayout.LayoutParams nl=lp(-1,-2);nl.topMargin=dp(18);content.addView(note,nl);
        TextView help=txt("Find your PC address: on Windows, open Command Prompt and run ipconfig. Use the IPv4 Address under your active Wi-Fi or Ethernet adapter.",12,MUTED,false);help.setGravity(Gravity.CENTER);LinearLayout.LayoutParams hl=lp(-1,-2);hl.topMargin=dp(14);content.addView(help,hl);
        scroll.addView(content);root.addView(scroll,lp(-1,-1));setContentView(root);
    }
    private String normalize(String input){
        if(input==null||input.isEmpty())return null;String value=input;
        if(!value.matches("(?i)^https?://.*"))value="http://"+value;
        try{URI u=new URI(value);if(u.getHost()==null)return null;String scheme=u.getScheme();if(!"http".equalsIgnoreCase(scheme))return null;int port=u.getPort()==-1?3000:u.getPort();if(port!=3000)return null;return "http://"+u.getHost()+":3000";}catch(Exception e){return null;}
    }
    private void connectTo(String url){currentUrl=url;prefs.edit().putString(KEY_SERVER,url).apply();showWebScreen();webView.loadUrl(url);}
    private void showWebScreen(){
        root=col();root.setBackgroundColor(BG);LinearLayout bar=new LinearLayout(this);bar.setGravity(Gravity.CENTER_VERTICAL);bar.setPadding(dp(10),dp(5),dp(10),dp(5));bar.setBackgroundColor(CARD);
        LinearLayout labels=col();labels.addView(txt("STREAMFX MOBILE",13,GOLD,true),lp(-1,-2));labels.addView(txt(currentUrl,10,MUTED,false),lp(-1,-2));bar.addView(labels,new LinearLayout.LayoutParams(0,-2,1));
        Button change=btn("CHANGE SERVER",BLUE);change.setTextSize(10);bar.addView(change,lp(-2,42));change.setOnClickListener(v->showConnectScreen());root.addView(bar,lp(-1,54));
        connectionLabel=txt("Connecting to StreamFX…",11,MUTED,false);connectionLabel.setGravity(Gravity.CENTER_VERTICAL);connectionLabel.setPadding(dp(12),0,dp(12),0);root.addView(connectionLabel,lp(-1,28));
        webView=new WebView(this);webView.setBackgroundColor(BG);WebSettings s=webView.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setDatabaseEnabled(true);s.setLoadsImagesAutomatically(true);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setMediaPlaybackRequiresUserGesture(true);
        webView.setWebChromeClient(new WebChromeClient());webView.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){if(connectionLabel!=null)connectionLabel.setText("Opening StreamFX dashboard…");}
            @Override public void onPageFinished(WebView v,String url){if(connectionLabel!=null)connectionLabel.setText("Dashboard loaded • "+currentUrl);}
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){if(req.isForMainFrame()&&connectionLabel!=null)connectionLabel.setText("Cannot reach PC. Check Wi-Fi, IP address and Windows Firewall.");}
        });root.addView(webView,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
    }
    @Override public void onBackPressed(){if(webView!=null&&webView.canGoBack())webView.goBack();else showConnectScreen();}
    @Override protected void onDestroy(){if(webView!=null){webView.stopLoading();webView.destroy();webView=null;}super.onDestroy();}
}
