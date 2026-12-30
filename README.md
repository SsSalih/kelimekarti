# Mürekkep

Kişisel İngilizce kelime defteri. Telefonda (Android APK) ve tarayıcıda çalışır, çevrimdışı kullanılabilir. İstenirse kendi sunucunla cihazlar arasında eşitlenir.

## Geliştirme

Node 24 gerekir.

```bash
npm ci
npm run dev        # arayüz, http://localhost:5173
npm run server     # sunucu, http://localhost:8080 (önce npm run build)
npm test           # testler
npm run build      # tip denetimi ve derleme
```

`main` dalına gönderilen her değişiklik GitHub Actions'ta test edilir, derlenir ve yeni bir APK sürümü olarak yayımlanır.

## Sunucu kurulumu

Sunucuda depoyu indir, klasöründe `.env` adlı bir dosya aç:

```bash
# Zorunlu say: bu anahtar yoksa adresi bilen herkes verileri okuyup silebilir.
MUREKKEP_API_KEY=uzun-rastgele-bir-anahtar
# İsteğe bağlı: günlük yedeğin ikinci kopyası, tercihen başka bir diskte.
MUREKKEP_BACKUP_COPY=/mnt/yedek-disk/murekkep
```

Anahtar üretmek için:

```bash
openssl rand -hex 32
```

Başlat ya da güncelle:

```bash
sh scripts/sunucu-guncelle.sh
```

Bu betik yayımlanmış son APK ile aynı sürümü kurar; sürüm zaten kuruluysa hiçbir şey yapmaz. Web'in telefonun gerisinde kalmaması için `crontab -e` ile 15 dakikada bir çalıştır (klasörü kendine göre değiştir):

```
*/15 * * * * cd /home/kullanici/kelimekarti && sh scripts/sunucu-guncelle.sh >> /tmp/murekkep-guncelle.log 2>&1
```

Sonra uygulamada **Ayarlar → Sunucu Bağlantısı** bölümüne sunucu adresini ve aynı anahtarı yaz. Anahtarı değiştirirsen her cihazda yeniden girmen gerekir.

### Ortam değişkenleri

| Değişken | Ne işe yarar |
| --- | --- |
| `MUREKKEP_API_KEY` | Bütün `/api` isteklerinde istenen anahtar |
| `MUREKKEP_ALLOWED_HOSTS` | Sunucuya kendi alan adınla bağlanıyorsan o ad (virgülle ayır). IP adresleri, `localhost` ve `.ts.net` adları zaten açıktır |
| `MUREKKEP_ALLOWED_ORIGINS` | Arayüzü başka bir adresten açıyorsan o adres |
| `MUREKKEP_BACKUP_COPY` | Günlük yedeğin ikinci kopyasının klasörü (docker compose) |
| `PIXABAY_API_KEY`, `PEXELS_API_KEY` | Resim aramasına ek kaynaklar |

### Dışarıdan bağlanma

Sunucuda ve telefonda Tailscale kuruluysa sunucunun Tailscale adresi (`http://100.x.y.z:8080`) her yerde çalışır ve bağlantı Tailscale tarafından şifrelenir. 8080 kapısını modemden internete açma.

Tarayıcıda `https` istersen:

```bash
tailscale serve --bg 8080
```

### Yedekler

Sunucu her gün `data/yedekler` klasörüne bir yedek alır. Geri yüklemek için sunucuyu durdur, `data/murekkep.db` dosyasını yedekle değiştir ve yeniden başlat:

```bash
docker compose down
cp data/yedekler/<yedek-dosyası> data/murekkep.db
rm -f data/murekkep.db-wal data/murekkep.db-shm
docker compose up -d
```

## Bilinen sınırlar

- Sunucudaki sesler Google Çeviri'nin resmî olmayan adresinden alınır ve sunucuda saklanır. Bu adres kapanırsa uygulama cihazın kendi sesine geçer.
- Kelime seviyeleri CEFR-J Vocabulary Profile 1.5 ve Octanove Vocabulary Profile C1/C2 1.0 (CC BY-SA 4.0) listelerine dayanır.
- Fotoğraflar Wikimedia Commons'tandır; yazar ve lisansları uygulamada **Ayarlar → Resim kaynakları** ekranındadır.
