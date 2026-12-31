# SPRİNTio · DeHost üzerinde elle yayın

Yayın yalnızca sunucu yöneticisi açıkça başlattığında çalışır. Zamanlayıcı, otomatik GitHub sorgusu ve sunucuda kalıcı GitHub anahtarı gerekmez. Kurulum kendi başına yayın yapmaz.

## Bir kez

DeHost üzerinde incelenmiş, güvenilir ve yönetici dışındaki kişilerin değiştiremediği bir Git kopyası kullanın. Ubuntu üzerinde Docker Engine, Buildx, Git, Python 3, curl ve flock gerekir. Canlı Docker ortam dosyası /etc/sprintos/production.env konumunda root:root ve 0600 olmalı. Ortam dosyasını depoya veya sohbete koymayın. NEXT_PUBLIC_ değerleri KEY=value biçiminde tırnaksız olmalıdır.

Mevcut sprintos-dehost-edge konteynerinin host ağında çalıştığını ve /etc/sprintos/nginx-production.conf dosyasının bağlı olduğunu doğrulayın. Tek bir localhost hedef portu beklenir. Canlı uygulamanın özel bağlama, ağ ve yerel servis gereksinimleri varsa bunları doğrulamadan yayın yapmayın. En az 6 GiB kullanılabilir RAM ve Docker bölümünde 12 GiB boş alan gerekir.

Git kopyasının kök dizininde çalıştırın.

```sh
bash ops/dehost/test.sh
sudo bash ops/dehost/install.sh
sudo /opt/sprintos-release/run check "$PWD"
```

## Her yayın

Son onaylanan kodu sunucuya aktarın. Aşağıdaki ilk komutun çıktısını onaylı GitHub commit kimliğiyle karşılaştırın. Yalnızca HEAD içindeki dosyalar kullanılır. Kaydedilmemiş değişiklikler alınmaz.

```sh
git rev-parse HEAD
sudo /opt/sprintos-release/run publish "$PWD"
```

TypeScript, uygulama testleri, derleme ve adayın giriş ekranı başarılı olana kadar trafik değişmez. Nginx değişikliği öncesinde mevcut yapılandırma ve port saklanır. İki alan adında giriş ekranı, JavaScript ve /_next/static/sprintos-version.txt doğrulanır. Ardından yönetici oturumunda Ödemeler, Alacak mutabakatı, Raporlar, PDF ve Excel işlemlerini doğrulayın. Veritabanı bu adımlarda yedeklenmez veya taşınmaz.

## Geri alma

Yayın sonrası kontrol başarısız olursa betik önceki Nginx ayarını geri yüklemeyi dener. Elle geri dönmek için önceki uygulamanın çalıştığını doğrulayın ve `sudo /opt/sprintos-release/run rollback` kullanın. Bu işlem yeni yayınları duraklatır. Hata incelendikten sonra /var/lib/sprintos-release/paused dosyasını arşivleyin. Başarısız sürümün aynı kimlikle yeniden denenmesi için önce sebebi giderin ve failed dosyasını arşivleyin. Betik yalnız kendi yönettiği iki sürümden eski konteynerleri kaldırır. Önceden kurulu uygulamayı silmez.
