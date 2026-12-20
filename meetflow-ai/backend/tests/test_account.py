from .test_api import account
def test_profile_and_password_rotation(client):
    h=account(client)
    r=client.patch("/api/auth/profile",headers=h,json={"name":"Alice Updated"})
    assert r.status_code==200 and r.json()["name"]=="Alice Updated"
    r=client.post("/api/auth/change-password",headers=h,json={"current_password":"wrong","new_password":"replacement-password"})
    assert r.status_code==400
    r=client.post("/api/auth/change-password",headers=h,json={"current_password":"long-password-123","new_password":"replacement-password"})
    assert r.status_code==200,r.text
    assert client.get("/api/auth/me",headers=h).status_code==401
    new={"Authorization":"Bearer "+r.json()["token"]}
    assert client.get("/api/auth/me",headers=new).json()["name"]=="Alice Updated"
