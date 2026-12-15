# A Tour of the Library

::: info Draft in progress
This page is a stub — content is on the way.
:::

So here's what we're going to do: We're going to hit EVERYTHING in the library.  Every function, class, constant, and type.  You're going to hear about what it does, when you'd use it, and maybe some pitfalls.

But here's what I'm going to say: go easy on yourself.  It's a big library.  Not everything is vitally important to every use case you're going to run into.  Sometimes you don't need to understand everything deeply.  Sometimes, you just gotta know that it's there.

When you go through every utility in RxJS, you start to see some patterns.  You start to see that some things feel very array-like.  Some things feel very promise-like.  Some things are just there because the browser is the way that it is or because the abstractions of RxJS sometimes gloss over details that are actually quite important.

I decided that these following categories are a good way of going through the library, and hopefully they'll help you know what tool to reach for when you need it.  There are:

* **The Observable Universe**: including Observables, Observers, and Subscriptions; Observable creation operators; Subjects
* **Iterable-like Operators**: introducing "pipeable operators" and all the array-like things we can do with Observables.  Well, iterable-like things.  `map`, `filter`, and why the devil there are 4 different variations on `flatMap`.
* **Process Management**: this includes error handling, timing, combining, looping, and all the other ways we can manage processes.
* **Testing & Debugging**: including marble testing, 
