sub Main(args as Object)
  screen = CreateObject("roSGScreen")
  port = CreateObject("roMessagePort")
  screen.setMessagePort(port)
  if args.fixture = "shadows"
    screen.createScene("ButtonShadowScene")
  else if args.fixture = "recipes"
    screen.createScene("EffectRecipesScene")
  else if args.fixture = "parity"
    screen.createScene("EffectParityScene")
  else
    screen.createScene("NativeButtonShadowScene")
  end if
  screen.show()
  while true
    msg = wait(0, port)
    if type(msg) = "roSGScreenEvent" and msg.isScreenClosed() then return
  end while
end sub
