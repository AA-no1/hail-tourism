// عنوان الباك. غيّره عند النشر، مثلاً 'https://api.example.sa' (بدون / في الآخر)
window.HAIL_CONFIG = {
  // محلياً (الواجهة على 8080) يتصل بالباك على 3000؛ وعلى الاستضافة (خدمة واحدة) نفس العنوان
  API_BASE: location.port === '8080' ? location.protocol + '//' + location.hostname + ':3000' : '',
};
