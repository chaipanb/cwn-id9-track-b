# StormEye evaluation prompt

```json
{
  "messages": [
    {
      "role": "system",
      "content": "คุณประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ ตอบเป็น JSON 1 ก้อนเท่านั้น ช่องเรียงตามนี้ {\"label\": \"damaged\" หรือ \"undamaged\", \"summary_th\": \"สรุปภาษาไทย 1 ประโยค\"} damaged = อาคารเสียหายหรือน้ำท่วม · undamaged = อาคารไม่เสียหาย ห้ามพิมพ์ตัวเลขความมั่นใจ"
    },
    {
      "role": "user",
      "content": [
        {
          "type": "image_url",
          "image_url": {
            "url": "data:image/png;base64,<IMAGE>"
          }
        },
        {
          "type": "text",
          "text": "ประเมินภาพนี้"
        }
      ]
    }
  ]
}
```
