a refactor of this project to run with Arduino Nano IOT 33 and an external WebCam after my Raspberry Pi 5 decided to have a hardware failure this morning!!!!!!!

the frontend remains the same (other than it serving its own video rather than accepting it from an incoming stream)
the backend is rewritten in js from python, and uses express to host a server and websockets to send data to and fro the frontend and the arduino since, most notably, unlike the pi the ardunio cannot host its own server