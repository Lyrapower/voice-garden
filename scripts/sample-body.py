# Samples the Z-Anatomy derived RELAE model into two small point sets (skin, bone).
import json,struct,random,math,array
import sys
# Usage: python3 scripts/sample-body.py path/to/bodymap/app/public/model
R=sys.argv[1].rstrip("/")+"/"
b=open(R+"body.glb","rb").read(); n=struct.unpack("<I",b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]
parts=json.load(open(R+"body.parts.json"))
def acc(i):
    a=j["accessors"][i]; v=j["bufferViews"][a["bufferView"]]; o=v.get("byteOffset",0)+a.get("byteOffset",0)
    k={"VEC3":3,"SCALAR":1}[a["type"]]; t={5126:"f",5125:"I",5123:"H"}[a["componentType"]]
    x=array.array(t); x.frombytes(B[o:o+a["count"]*k*x.itemsize]); return x

def sample(want,seed,N):
    T=[];W=[]
    for x in j["nodes"]:
        if "mesh" not in x: continue
        nm=x["name"]; L=parts["nodes"].get(nm,{}).get("layer")
        if (nm=="Skin") != (want=="skin"): continue
        if want!="skin" and L!=want: continue
        assert not any(k in x for k in("matrix","translation","rotation","scale")),nm
        for p in j["meshes"][x["mesh"]]["primitives"]:
            P=acc(p["attributes"]["POSITION"]);Q=acc(p["attributes"]["NORMAL"]);I=acc(p["indices"])
            for t in range(0,len(I),3):
                a,b_,c=[I[t+k]*3 for k in range(3)]
                u=[P[b_+k]-P[a+k] for k in range(3)];v=[P[c+k]-P[a+k] for k in range(3)]
                cr=(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])
                y=P[a+1]; w=math.sqrt(sum(q*q for q in cr))*(2.2 if y>1.45 or (abs(P[a])>.24) else 1)
                T.append((P,Q,a,b_,c));W.append(w)
    r=random.Random(seed); out=bytearray(); print(want,len(T))
    for P,Q,a,b_,c in r.choices(T,W,k=N):
        s,t=r.random(),r.random()
        if s+t>1:s,t=1-s,1-t
        q=1-s-t
        p=[P[a+k]*q+P[b_+k]*s+P[c+k]*t for k in range(3)]; m=[Q[a+k]*q+Q[b_+k]*s+Q[c+k]*t for k in range(3)]
        l=math.sqrt(sum(x*x for x in m)) or 1; m=[x/l for x in m]; l=sum(abs(x) for x in m); ox,oy=m[0]/l,m[1]/l
        if m[2]<0: ox,oy=(1-abs(oy))*(1 if ox>=0 else -1),(1-abs(ox))*(1 if oy>=0 else -1)
        p[1]-=.857
        out+=struct.pack("<3h2b",*[round(x*32000) for x in p],round(ox*127),round(oy*127))
    return out
d=sample("skin",1,24000)+sample("bone",2,16000)
open("public/lyra/body.bin","wb").write(d); print(len(d))
