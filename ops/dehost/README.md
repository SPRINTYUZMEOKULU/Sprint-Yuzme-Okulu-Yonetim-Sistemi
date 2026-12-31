# SPRİNTio · DeHost yayını

DeHost üzerindeki zamanlayıcı her beş dakikada bir ana dalı yalnızca okuma yetkisiyle alır. Yeni sürümün TypeScript, ödeme, tarih, rapor ve üretim derlemesi başarılı olana kadar trafik değişmez. Eski uygulama ve Nginx yapılandırması geri dönüş için korunur. Bu işlem veritabanı yedeği almaz, şema değişikliği veya veri düzeltmesi yapmaz.

## İlk kurulum

Sunucu yöneticisi bu dizini güvenilir bir kopyadan DeHost'a aktarır ve dosyaları inceler. Sunucuda Ubuntu, systemd, Docker Engine ve Buildx, Git, OpenSSH, curl, Python 3 ve flock gerekir. Ana dala yazabilenler üretime uygulama göndereceğinden ana dal değişikliklerini yetkili kişilerle sınırlandırın.

1. Sunucuda bu dizinde `sudo bash prepare-key.sh` çalıştırın. Sadece ekranda gösterilen açık anahtarı [GitHub Deploy keys](https://github.com/SPRINTYUZMEOKULU/Sprint-Yuzme-Okulu-Yonetim-Sistemi/settings/keys) bölümüne ekleyin. Yazma iznini açmayın. Özel anahtar sunucudan çıkmaz. GitHub sunucu anahtarının resmi parmak izini doğrulayıp root kullanıcısının known_hosts dosyasında güvenilir olarak tanımlayın.
2. Mevcut uygulamanın doğrulanmış Docker ortam dosyasını /etc/sprintos/production.env konumunda root:root ve 0600 izinleriyle hazır edin. Canlı ayarları tahmin etmeyin. NEXT_PUBLIC_ değerleri tırnaksız KEY=value biçiminde olmalıdır. Üretim sırlarını GitHub'a, sohbete veya derleme ortamına aktarmayın.
3. sprintos-dehost-edge konteynerinin host ağında olduğunu ve /etc/sprintos/nginx-production.conf dosyasını bağladığını kontrol edin. Betik tek bir 127.0.0.1 hedef portu bekler. Çalışan uygulama özel ağ, birim, dosya veya başka yerel servislere bağlıysa kurulumdan önce yeni uygulamanın aynı gereksinimlerini doğrulayın. Her iki alan adının aynı sunucuya erişmesi gerekir. En az 6 GiB kullanılabilir RAM ve Docker bölümünde 12 GiB boş alan gerekir.
4. Normal kullanıcıyla `bash test.sh` çalıştırın. Bu testler geçici dizinde sahte araçlarla çalışır. Ardından `sudo bash install.sh` ilk gerçek yayını başlatır. Başarılı olursa zamanlayıcı devreye girer. Günlükler için `sudo journalctl -u sprintos-release.service -n 80`, zamanlama için `systemctl list-timers sprintos-release.timer` kullanın.
5. İki alan adında /_next/static/sprintos-version.txt ile beklenen commit kimliğini karşılaştırın. Yönetici oturumunda Ödemeler → Alacak mutabakatı ve Raporlar → PDF, Excel adımlarını kontrol edin. Giriş ve sürüm denetimi oturum içi işlemleri kapsamaz.

## Hata ve geri dönüş

- Derleme, açılış veya yayın testi başarısız olursa aynı sürüm tekrar denenmez. Yeni commit tekrar denenebilir. Sebep giderilirse /var/lib/sprintos-release/failed dosyasını arşivleyip servisi yeniden başlatın.
- Son başarılı yayını geri almak için `sudo systemctl stop sprintos-release.timer` ardından `sudo /opt/sprintos-release/run rollback` kullanın. Önceki servisin /login yanıtı gerekir. İşlem otomatik yayını duraklatır. Geri alınan hatalı kodu ana dalda düzeltmeden yeniden başlatmayın. Önceki sürümü ve verileri doğrulayın. Devam etmek için paused dosyasını arşivleyin ve install.sh komutunu tekrar çalıştırın.
- Kurulumdan önce çalışan uygulama otomatik silinmez. Yalnızca bu aracın oluşturduğu, önceki sürümden de eski konteynerler başarılı bir yayın sonrasında kaldırılır. Derleme önbelleği ve disk kullanımını izleyin.
- Dağıtım betikleri sunucu üzerinde sabit tutulur. Betik veya Dockerfile değişikliklerini ayrıca inceleyip yeniden kurun. Güncel Next.js yapılandırması değiştiğinde Dockerfile içindeki çalışma zamanı ayarlarını eşitleyin.
