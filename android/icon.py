from playwright.sync_api import sync_playwright
# A hard hat standing on the risk grid.
mark='''<g transform="translate(256 256) scale({s}) translate(-256 -256)"><path d="M118 268c0-84 58-146 138-146s138 62 138 146z" fill="#F2B71B"/><path d="M226 128c8-14 52-14 60 0v92h-60z" fill="#FFD766"/><rect x="92" y="262" width="328" height="34" rx="17" fill="#F2B71B"/><g><rect x="136" y="318" width="72" height="54" rx="9" fill="#3E9A5F"/><rect x="220" y="318" width="72" height="54" rx="9" fill="#F08A24"/><rect x="304" y="318" width="72" height="54" rx="9" fill="#D2412F"/></g></g>'''
def svg(s,bg): return f'<body style="margin:0"><svg width="100%" height="100vh" viewBox="0 0 512 512">{bg}{mark.format(s=s)}</svg>'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for path,sz,s,bg in [('drawable-xxxhdpi/ic_fg',432,.86,''),('mipmap-xxxhdpi/ic_launcher',192,1.05,'<rect width="512" height="512" rx="110" fill="#0F2A43"/>'),('mipmap-xhdpi/ic_launcher',96,1.05,'<rect width="512" height="512" rx="110" fill="#0F2A43"/>')]:
        pg=b.new_page(viewport={'width':sz,'height':sz}); pg.set_content(svg(s,bg)); pg.screenshot(path=f'android/res/{path}.png',omit_background=True)
