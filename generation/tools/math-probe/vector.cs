// Minimal scalar and vector math for offline data tests. This file must stay outside Unity Assets.
using System;
using System.Linq;
namespace UnityEngine {
 public struct Vector2 {
  public float x,y;
  public Vector2(float x,float y){this.x=x;this.y=y;}
  public static Vector2 zero=>new Vector2(0,0);
  public float sqrMagnitude=>x*x+y*y;
  public float magnitude=>(float)Math.Sqrt(sqrMagnitude);
  public Vector2 normalized=>magnitude>1e-6f?this/magnitude:zero;
  public static float Distance(Vector2 a,Vector2 b)=>(a-b).magnitude;
  public static float Dot(Vector2 a,Vector2 b)=>a.x*b.x+a.y*b.y;
  public static Vector2 Lerp(Vector2 a,Vector2 b,float t)=>a+(b-a)*Mathf.Clamp01(t);
  public static Vector2 operator+(Vector2 a,Vector2 b)=>new Vector2(a.x+b.x,a.y+b.y);
  public static Vector2 operator-(Vector2 a,Vector2 b)=>new Vector2(a.x-b.x,a.y-b.y);
  public static Vector2 operator-(Vector2 a)=>new Vector2(-a.x,-a.y);
  public static Vector2 operator*(Vector2 a,float b)=>new Vector2(a.x*b,a.y*b);
  public static Vector2 operator*(float a,Vector2 b)=>b*a;
  public static Vector2 operator/(Vector2 a,float b)=>new Vector2(a.x/b,a.y/b);
 }
 public struct Vector3 {
  public float x,y,z;
  public Vector3(float x,float y,float z){this.x=x;this.y=y;this.z=z;}
  public static Vector3 up=>new Vector3(0,1,0);
  public static Vector3 right=>new Vector3(1,0,0);
  public static Vector3 forward=>new Vector3(0,0,1);
  public float sqrMagnitude=>x*x+y*y+z*z;
  public float magnitude=>(float)Math.Sqrt(sqrMagnitude);
  public Vector3 normalized=>magnitude>1e-6f?this/magnitude:new Vector3();
  public void Normalize(){this=this.normalized;}
  public static Vector3 Cross(Vector3 a,Vector3 b)=>new Vector3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  public static float Dot(Vector3 a,Vector3 b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  public static Vector3 operator+(Vector3 a,Vector3 b)=>new Vector3(a.x+b.x,a.y+b.y,a.z+b.z);
  public static Vector3 operator-(Vector3 a,Vector3 b)=>new Vector3(a.x-b.x,a.y-b.y,a.z-b.z);
  public static Vector3 operator-(Vector3 a)=>new Vector3(-a.x,-a.y,-a.z);
  public static Vector3 operator*(Vector3 a,float b)=>new Vector3(a.x*b,a.y*b,a.z*b);
  public static Vector3 operator*(float a,Vector3 b)=>b*a;
  public static Vector3 operator/(Vector3 a,float b)=>new Vector3(a.x/b,a.y/b,a.z/b);
 }
 public static class Mathf {
  public const float PI=3.14159274f,Deg2Rad=PI/180f;
  public static int CeilToInt(float x)=>(int)Math.Ceiling(x);
  public static int FloorToInt(float x)=>(int)Math.Floor(x);
  public static int RoundToInt(float x)=>(int)Math.Round(x);
  public static float Round(float x)=>(float)Math.Round(x);
  public static float Sin(float x)=>(float)Math.Sin(x);
  public static float Cos(float x)=>(float)Math.Cos(x);
  public static float Abs(float x)=>Math.Abs(x);
  public static int Abs(int x)=>Math.Abs(x);
  public static float Sign(float x)=>x>=0?1:-1;
  public static float Clamp(float x,float a,float b)=>Math.Max(a,Math.Min(x,b));
  public static int Clamp(int x,int a,int b)=>Math.Max(a,Math.Min(x,b));
  public static float Clamp01(float x)=>Clamp(x,0,1);
  public static float InverseLerp(float a,float b,float x)=>a==b?0:Clamp01((x-a)/(b-a));
  public static float Lerp(float a,float b,float t)=>a+(b-a)*Clamp01(t);
  public static float Max(params float[] a)=>a.Max();
  public static float Min(params float[] a)=>a.Min();
  public static int Max(params int[] a)=>a.Max();
  public static int Min(params int[] a)=>a.Min();
  public static float SmoothStep(float a,float b,float t){t=Clamp01(t);return Lerp(a,b,t*t*(3-2*t));}
 }
}
