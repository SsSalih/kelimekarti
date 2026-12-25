package com.salih.murekkep;

import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "MurekkepTts")
public class MurekkepTtsPlugin extends Plugin implements TextToSpeech.OnInitListener {

    private TextToSpeech tts;
    private volatile boolean ready = false;
    private volatile boolean initFailed = false;

    private PluginCall pendingCall;
    private String pendingText;
    private String pendingLang;
    private float pendingRate = 0.95f;

    @Override
    public void load() {
        ensureEngine();
    }

    private synchronized void ensureEngine() {
        if (tts != null) {
            return;
        }
        try {
            ready = false;
            initFailed = false;
            tts = new TextToSpeech(getContext().getApplicationContext(), this);
        } catch (Exception ex) {
            initFailed = true;
            tts = null;
        }
    }

    @Override
    public void onInit(int status) {
        PluginCall callToRun = null;
        String textToRun = null;
        String langToRun = null;
        float rateToRun = 0.95f;

        synchronized (this) {
            if (status == TextToSpeech.SUCCESS) {
                ready = true;
                initFailed = false;
                if (pendingCall != null && pendingText != null) {
                    callToRun = pendingCall;
                    textToRun = pendingText;
                    langToRun = pendingLang;
                    rateToRun = pendingRate;
                    pendingCall = null;
                    pendingText = null;
                    pendingLang = null;
                }
            } else {
                ready = false;
                initFailed = true;
                if (pendingCall != null) {
                    callToRun = pendingCall;
                    pendingCall = null;
                    pendingText = null;
                    pendingLang = null;
                }
            }
        }

        if (callToRun != null) {
            if (ready && textToRun != null) {
                executeSpeak(callToRun, textToRun, langToRun, rateToRun);
            } else {
                JSObject ret = new JSObject();
                ret.put("spoken", false);
                callToRun.resolve(ret);
            }
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String rawText = call.getString("text", "");
        String text = rawText != null ? rawText.trim() : "";
        String lang = call.getString("lang", "en-US");
        Float rawRate = call.getFloat("rate", 0.95f);
        float rate = rawRate != null ? Math.min(1.8f, Math.max(0.5f, rawRate)) : 0.95f;

        if (text.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("spoken", false);
            call.resolve(ret);
            return;
        }

        synchronized (this) {
            if (tts == null && !initFailed) {
                ensureEngine();
            }
            if (initFailed) {
                // Retry once in case speech service became available
                tts = null;
                ensureEngine();
            }
            if (tts == null || initFailed) {
                JSObject ret = new JSObject();
                ret.put("spoken", false);
                call.resolve(ret);
                return;
            }
            if (!ready) {
                if (pendingCall != null) {
                    JSObject superseded = new JSObject();
                    superseded.put("spoken", false);
                    pendingCall.resolve(superseded);
                }
                pendingCall = call;
                pendingText = text;
                pendingLang = lang != null ? lang : "en-US";
                pendingRate = rate;
                return;
            }
        }

        executeSpeak(call, text, lang != null ? lang : "en-US", rate);
    }

    private void executeSpeak(PluginCall call, String text, String langTag, float rate) {
        JSObject ret = new JSObject();
        try {
            if (tts == null || !ready) {
                ret.put("spoken", false);
                call.resolve(ret);
                return;
            }

            Locale desired = Locale.forLanguageTag(langTag);
            int langResult = tts.setLanguage(desired);
            if (
                langResult == TextToSpeech.LANG_MISSING_DATA ||
                langResult == TextToSpeech.LANG_NOT_SUPPORTED
            ) {
                desired = Locale.US;
                tts.setLanguage(Locale.US);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                try {
                    Set<Voice> voices = tts.getVoices();
                    if (voices != null && !voices.isEmpty()) {
                        Voice bestVoice = null;
                        int bestScore = -1;
                        String desiredLang = desired.getLanguage().toLowerCase(Locale.ROOT);
                        String desiredCountry = desired.getCountry().toLowerCase(Locale.ROOT);

                        for (Voice voice : voices) {
                            if (voice == null || voice.getLocale() == null) continue;
                            Locale vLoc = voice.getLocale();
                            if (!desiredLang.equals(vLoc.getLanguage().toLowerCase(Locale.ROOT))) {
                                continue;
                            }
                            int score = 0;
                            if (
                                !desiredCountry.isEmpty() &&
                                desiredCountry.equals(vLoc.getCountry().toLowerCase(Locale.ROOT))
                            ) {
                                score += 50;
                            } else {
                                score += 20;
                            }
                            int q = voice.getQuality();
                            if (q >= Voice.QUALITY_VERY_HIGH) {
                                score += 40;
                            } else if (q >= Voice.QUALITY_HIGH) {
                                score += 25;
                            } else if (q >= Voice.QUALITY_NORMAL) {
                                score += 10;
                            }
                            if (!voice.isNetworkConnectionRequired()) {
                                score += 15;
                            }
                            if (score > bestScore) {
                                bestScore = score;
                                bestVoice = voice;
                            }
                        }

                        if (bestVoice != null) {
                            tts.setVoice(bestVoice);
                        }
                    }
                } catch (Exception ignored) {
                    // Keep default voice if inspecting voices fails
                }
            }

            tts.setSpeechRate(rate);
            int speakRes = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "murekkep-" + System.currentTimeMillis());
            ret.put("spoken", speakRes == TextToSpeech.SUCCESS);
        } catch (Exception ex) {
            ret.put("spoken", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            synchronized (this) {
                if (pendingCall != null) {
                    JSObject superseded = new JSObject();
                    superseded.put("spoken", false);
                    pendingCall.resolve(superseded);
                    pendingCall = null;
                    pendingText = null;
                    pendingLang = null;
                }
            }
            if (tts != null && ready) {
                tts.stop();
            }
        } catch (Exception ignored) {
            // Ignore stop errors
        }
        call.resolve();
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", !initFailed);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) {
            if (pendingCall != null) {
                JSObject ret = new JSObject();
                ret.put("spoken", false);
                pendingCall.resolve(ret);
                pendingCall = null;
                pendingText = null;
                pendingLang = null;
            }
            ready = false;
            if (tts != null) {
                try {
                    tts.stop();
                    tts.shutdown();
                } catch (Exception ignored) {
                    // Ignore shutdown errors
                }
                tts = null;
            }
        }
        super.handleOnDestroy();
    }
}
